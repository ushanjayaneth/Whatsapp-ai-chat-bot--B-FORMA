import { BadRequestException, type PipeTransform } from '@nestjs/common';
import { z } from 'zod';

export function zodIssues(error: z.ZodError): Record<string, string[]> {
  const issues: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_';
    (issues[key] ??= []).push(issue.message);
  }
  return issues;
}

export class ValidationException extends BadRequestException {
  constructor(public readonly issues: Record<string, string[]>) {
    super({ statusCode: 400, error: 'validation_failed', message: 'Some fields need attention', issues });
  }
}

/** `@Body(new ZodPipe(schema))` / `@Query(new ZodPipe(schema))`: validates and returns the parsed value. */
export class ZodPipe<T extends z.ZodType> implements PipeTransform<unknown, z.output<T>> {
  constructor(private readonly schema: T) {}

  transform(value: unknown): z.output<T> {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) throw new ValidationException(zodIssues(result.error));
    return result.data;
  }
}

const uuid = z.string().uuid();

/** `@Param('id', ParseUuid)` */
export const ParseUuid: PipeTransform<unknown, string> = {
  transform(value: unknown): string {
    const result = uuid.safeParse(value);
    if (!result.success) throw new ValidationException({ id: ['Not a valid id'] });
    return result.data;
  },
};

export function parseWith<T extends z.ZodType>(schema: T, data: unknown): z.output<T> {
  return new ZodPipe(schema).transform(data);
}
