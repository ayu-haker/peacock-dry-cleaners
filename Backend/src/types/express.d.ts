import type { UserRole, Capability } from '../modules/users/users.model';

export interface AuthenticatedUser {
  id: string;
  role: UserRole;
  storeId: string | null;
  /** Effective capabilities (custom ticks or role defaults). */
  permissions: Capability[];
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      /** Mongo filter fragment from storeScope middleware: {} for super_admin, { storeId } otherwise. */
      storeFilter?: Record<string, unknown>;
    }
  }
}

export {};
