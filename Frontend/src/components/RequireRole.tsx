import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { can } from '../lib/permissions';
import type { Capability, UserRole } from '../api/auth';

/** Route-level role gate — the nav hides links a role can't use, but a direct URL hit must still be blocked. */
export function RequireRole({ roles, children }: { roles: UserRole[]; children: ReactNode }) {
  const { user } = useAuth();

  if (!user || !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

/** Route-level capability gate — blocks a direct URL hit (server re-checks too). */
export function RequireCapability({ cap, children }: { cap: Capability; children: ReactNode }) {
  const { user } = useAuth();
  if (!can(user, cap)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}
