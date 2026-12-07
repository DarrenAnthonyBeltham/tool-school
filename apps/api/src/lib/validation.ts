import { AppError, uuidParamSchema } from '@tool-school/shared';
import type { Context } from 'hono';
import type { ZodType, ZodTypeDef } from 'zod';
import type { AppBindings } from '../types';

export async function parseJsonBody<Output, Input>(
  c: Context<AppBindings>,
  schema: ZodType<Output, ZodTypeDef, Input>
): Promise<Output> {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    throw new AppError('VALIDATION_ERROR', 400, 'Request body must be valid JSON');
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 400, 'Request body validation failed', {
      fieldErrors: parsed.error.flatten().fieldErrors
    });
  }

  return parsed.data;
}

export function parseQueryParams<Output, Input>(
  c: Context<AppBindings>,
  schema: ZodType<Output, ZodTypeDef, Input>
): Output {
  const parsed = schema.safeParse(c.req.query());
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 400, 'Query parameter validation failed', {
      fieldErrors: parsed.error.flatten().fieldErrors
    });
  }
  return parsed.data;
}

export function parseUuidParam(value: string | undefined, paramName: string): string {
  const parsed = uuidParamSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError('VALIDATION_ERROR', 400, `Invalid UUID for parameter ${paramName}`);
  }
  return parsed.data;
}