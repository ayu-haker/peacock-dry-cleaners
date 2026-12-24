import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { User, effectiveCaps, type UserRole, type Capability } from '../modules/users/users.model';

/**
 * Deny-by-default global guard (AGENTS.md §11): a forgotten route must fail
 * closed. Mounted as `app.use('/api', authGuard, routes)` in app.ts, so
 * req.path here is already stripped of the "/api" prefix — the only routes
 * that skip it are the explicit entries in PUBLIC_PATHS below.
 */
const PUBLIC_PATHS: ReadonlyArray<{ method: string; path: string }> = [
  { method: 'POST', path: '/auth/login' },
  { method: 'POST', path: '/riders/login' },
  { method: 'POST', path: '/riders/send-otp' },
  { method: 'POST', path: '/riders/verify-otp' },
];

// Whole prefixes that skip auth (each handler does its own gating, e.g. the
// public bill route validates its HMAC token). GET-only, deny-by-default stays.
const PUBLIC_PREFIXES: ReadonlyArray<{ method: string; prefix: string }> = [
  { method: 'GET', prefix: '/public/' },
  { method: 'GET', prefix: '/customer-portal/' },
  { method: 'POST', prefix: '/customer-portal/' },
];

interface SessionTokenPayload {
  id: string;
  role: UserRole;
  storeId: string | null;
}

function isPublicPath(req: Request): boolean {
  return (
    PUBLIC_PATHS.some((entry) => entry.method === req.method && req.path === entry.path) ||
    PUBLIC_PREFIXES.some((entry) => entry.method === req.method && req.path.startsWith(entry.prefix))
  );
}

export async function authGuard(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (isPublicPath(req)) {
    next();
    return;
  }

  const token = req.cookies?.[env.cookieName] as string | undefined;
  if (!token) {
    next(ApiError.unauthorized('Authentication required'));
    return;
  }

  let payload: SessionTokenPayload;
  try {
    payload = jwt.verify(token, env.jwtSecret) as SessionTokenPayload;
  } catch {
    next(ApiError.unauthorized('Invalid or expired session'));
    return;
  }

  try {
    // Load role/store/permissions fresh so access changes and deactivation take
    // effect immediately (the cookie lives 7 days). One indexed read per request.
    const user = await User.findById(payload.id).select('role storeId isActive permissions');
    if (!user || user.isActive === false) {
      next(ApiError.unauthorized('Your session is no longer valid.'));
      return;
    }
    req.user = {
      id: user._id.toString(),
      role: user.role,
      storeId: user.storeId ? user.storeId.toString() : null,
      permissions: effectiveCaps(user),
    };
    next();
  } catch (err) {
    next(err);
  }
}

/** Route-level guard for roles allowed beyond authentication, e.g. requireRole('super_admin'). */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(ApiError.unauthorized());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(ApiError.forbidden());
      return;
    }
    next();
  };
}

/** Route guard: allow if the user holds ANY of these capabilities (super_admin always passes). */
export function requireCapability(...caps: Capability[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(ApiError.unauthorized());
      return;
    }
    if (req.user.role === 'super_admin' || caps.some((c) => req.user!.permissions.includes(c))) {
      next();
      return;
    }
    next(ApiError.forbidden());
  };
}
