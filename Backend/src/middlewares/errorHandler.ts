import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';

interface MongoDuplicateKeyError extends Error {
  code: number;
  keyValue?: Record<string, unknown>;
}

function isDuplicateKeyError(err: unknown): err is MongoDuplicateKeyError {
  return typeof err === 'object' && err !== null && (err as { code?: number }).code === 11000;
}

/**
 * Single central error middleware (4-arg, last in the stack). Consistent
 * { success: false, message, errors? } shape; never leaks stack traces or
 * raw DB error strings in production — see AGENTS.md §9 and GUARDRAIL #10.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  let statusCode = 500;
  let message = 'Internal server error';
  let errors: unknown;

  if (err instanceof ApiError) {
    statusCode = err.statusCode;
    message = err.message;
    errors = err.errors;
  } else if (err instanceof mongoose.Error.ValidationError) {
    statusCode = 422;
    message = 'Validation failed';
    errors = Object.values(err.errors).map((e) => e.message);
  } else if (err instanceof mongoose.Error.CastError) {
    statusCode = 400;
    message = `Invalid value for field "${err.path}"`;
  } else if (isDuplicateKeyError(err)) {
    statusCode = 409;
    message = `Duplicate value for ${Object.keys(err.keyValue ?? {}).join(', ') || 'unique field'}`;
  } else if (env.isProduction) {
    // Unknown error in production: never leak err.message / stack.
    // eslint-disable-next-line no-console
    console.error('[unhandled error]', err);
  } else if (err instanceof Error) {
    message = err.message;
  }

  if (!env.isProduction && !(err instanceof ApiError) && statusCode === 500) {
    // eslint-disable-next-line no-console
    console.error(err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(errors !== undefined ? { errors } : {}),
  });
}
