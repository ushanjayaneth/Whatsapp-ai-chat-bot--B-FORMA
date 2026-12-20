import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Inject } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ZodError } from 'zod';
import type { ApiError } from '@forma/shared';
import { AppLogger } from './logger';
import { zodIssues } from './validation';

const CODES: Record<number, string> = {
  400: 'bad_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  409: 'conflict',
  413: 'payload_too_large',
  415: 'unsupported_media_type',
  422: 'unprocessable',
  423: 'locked',
  429: 'rate_limited',
};

/** PostgreSQL SQLSTATE codes surfaced by the driver adapter, which Prisma wraps in its message. */
function pgCode(e: unknown): string | null {
  const text = e instanceof Error ? e.message : '';
  const m = /Code:\s*`(\w{5})`/.exec(text);
  return m ? m[1]! : null;
}

function prismaCode(e: unknown): string | null {
  const code = (e as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^P\d{4}$/.test(code) ? code : null;
}

/**
 * One error shape for the whole API (ApiError in @forma/shared). Internal details never reach the client:
 * unexpected errors become a generic 500 with a request id that can be found in the logs.
 */
@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  constructor(@Inject(AppLogger) private readonly logger: AppLogger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();
    const body = this.toBody(exception, req.requestId);
    if (body.statusCode >= 500 || (exception as { __security?: boolean })?.__security) {
      this.logger.error(`${req.method} ${req.path} -> ${body.statusCode} [${req.requestId}] ${exception instanceof Error ? exception.stack ?? exception.message : String(exception)}`);
    }
    if (!res.headersSent) res.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, requestId?: string): ApiError {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const r = exception.getResponse();
      if (typeof r === 'object' && r !== null) {
        const o = r as Record<string, unknown>;
        const message = Array.isArray(o.message) ? o.message.join(', ') : typeof o.message === 'string' ? o.message : exception.message;
        return {
          statusCode: status,
          error: typeof o.error === 'string' && /^[a-z_]+$/.test(o.error) ? o.error : CODES[status] ?? 'error',
          message,
          ...(o.issues ? { issues: o.issues as Record<string, string[]> } : {}),
          requestId,
        };
      }
      return { statusCode: status, error: CODES[status] ?? 'error', message: String(r), requestId };
    }
    if (exception instanceof ZodError) {
      return { statusCode: 400, error: 'validation_failed', message: 'Some fields need attention', issues: zodIssues(exception), requestId };
    }
    const pg = pgCode(exception);
    const pr = prismaCode(exception);
    if (pr === 'P2002' || pg === '23505') return { statusCode: 409, error: 'conflict', message: 'That value is already in use', requestId };
    if (pr === 'P2003' || pg === '23503') return { statusCode: 409, error: 'conflict', message: 'Other records depend on this, so it cannot be changed that way', requestId };
    if (pr === 'P2025') return { statusCode: 404, error: 'not_found', message: 'Not found', requestId };
    if (pg === '23514') return { statusCode: 422, error: 'unprocessable', message: 'That change would break a data rule (for example stock below zero)', requestId };
    if (pg === '40001' || pg === '40P01') return { statusCode: 409, error: 'conflict', message: 'The data changed at the same moment. Please try again', requestId };
    if (pg === '42501') {
      // Row level security or a privilege stopped a query: a tenant-isolation bug or an attack. Log it loudly.
      (exception as { __security?: boolean }).__security = true;
      return { statusCode: 403, error: 'forbidden', message: 'Not allowed', requestId };
    }
    return { statusCode: 500, error: 'internal', message: 'Something went wrong. Quote the request id if you contact support', requestId };
  }
}
