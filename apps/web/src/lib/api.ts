import type { ApiError } from '@forma/shared';

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly error: string;
  readonly issues?: Record<string, string[]>;
  readonly requestId?: string;

  constructor(payload: ApiError) {
    super(payload.message || 'Request failed');
    this.name = 'ApiClientError';
    this.statusCode = payload.statusCode;
    this.error = payload.error;
    this.issues = payload.issues;
    this.requestId = payload.requestId;
  }
}

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipCsrf?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  headers.set('accept', 'application/json');

  let body: BodyInit | undefined;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.body);
  }

  if (MUTATING_METHODS.has(method) && !options.skipCsrf && csrfToken) {
    headers.set('x-csrf-token', csrfToken);
  }

  const url = path.startsWith('/api/') ? path : `/api${path.startsWith('/') ? path : `/${path}`}`;
  const res = await fetch(url, {
    ...options,
    method,
    headers,
    body,
    credentials: 'include',
    cache: 'no-store',
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') ?? '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    if (data && typeof data === 'object' && 'statusCode' in data && 'message' in data) {
      throw new ApiClientError(data as ApiError);
    }
    throw new ApiClientError({
      statusCode: res.status,
      error: res.statusText || 'error',
      message: typeof data === 'string' && data ? data : `Request failed (${res.status})`,
    });
  }

  return data as T;
}

export const api = {
  get: <T>(path: string, opts?: RequestOptions) => apiRequest<T>(path, { ...opts, method: 'GET' }),
  post: <T>(path: string, body?: unknown, opts?: RequestOptions) =>
    apiRequest<T>(path, { ...opts, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, opts?: RequestOptions) =>
    apiRequest<T>(path, { ...opts, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, opts?: RequestOptions) =>
    apiRequest<T>(path, { ...opts, method: 'PATCH', body }),
  delete: <T>(path: string, opts?: RequestOptions) => apiRequest<T>(path, { ...opts, method: 'DELETE' }),
};
