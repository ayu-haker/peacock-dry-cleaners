import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { UserRole } from '../modules/users/users.model';

export interface SessionTokenPayload {
  id: string;
  role: UserRole;
  storeId: string | null;
}

export function signSessionToken(payload: SessionTokenPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpiresIn } as jwt.SignOptions);
}
