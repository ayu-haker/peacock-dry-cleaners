import type { NextFunction, Request, Response } from 'express';
import { ApiError } from '../utils/ApiError';

/**
 * Computes the tenancy filter from the session — never from client input
 * (GUARDRAIL #7). super_admin sees all stores; every other role is pinned
 * to req.user.storeId. Attaches req.storeFilter for services to spread into
 * their Mongo queries.
 */
export function storeScope(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    next(ApiError.unauthorized());
    return;
  }

  if (req.user.role === 'super_admin') {
    req.storeFilter = {};
    next();
    return;
  }

  if (!req.user.storeId) {
    next(ApiError.forbidden('User has no assigned store'));
    return;
  }

  req.storeFilter = { storeId: req.user.storeId };
  next();
}
