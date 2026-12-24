import type { NextFunction, Request, Response } from 'express';
import { validationResult } from 'express-validator';
import { ApiError } from '../utils/ApiError';

/**
 * Runs after a module's *.validation.ts express-validator chains.
 * Mongoose schema validation is the second layer — this is the first.
 */
export function validate(req: Request, _res: Response, next: NextFunction): void {
  const result = validationResult(req);
  if (result.isEmpty()) {
    next();
    return;
  }
  next(ApiError.unprocessable('Validation failed', result.array()));
}
