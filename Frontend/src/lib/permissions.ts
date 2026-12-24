import type { Capability, SessionUser, UserRole } from '../api/auth';

/** Default ticks per role (mirrors the backend) — used to pre-fill the form when the role changes. */
export const ROLE_DEFAULT_CAPS: Record<UserRole, Capability[]> = {
  super_admin: ['manage_orders', 'manage_customers', 'view_money', 'manage_pricelist', 'manage_stores', 'manage_users'],
  store_manager: ['manage_orders', 'manage_customers', 'view_money', 'manage_users'],
  counter_staff: ['manage_orders', 'manage_customers'],
  rider: ['manage_orders'],
};

/** Capabilities + their labels for the Users tick-boxes (mirrors the backend enum). */
export const CAPABILITIES: Array<{ cap: Capability; label: string; hint: string }> = [
  { cap: 'manage_orders', label: 'Manage orders', hint: 'Create and run orders, advance status, print tags' },
  { cap: 'manage_customers', label: 'Manage customers', hint: 'Add and edit customers' },
  { cap: 'view_money', label: 'See money & reports', hint: 'Revenue, reports, order amounts, collect payment' },
  { cap: 'manage_pricelist', label: 'Edit price list', hint: 'Change the master price list' },
  // manage_stores is HQ-only (held via the HQ role, not granted per-user), so it's not a tick-box here.
  { cap: 'manage_users', label: 'Manage users', hint: 'Create users and set their access' },
];

/** Does this user hold a capability? super_admin always does. */
export function can(user: SessionUser | null | undefined, cap: Capability): boolean {
  if (!user) return false;
  return user.role === 'super_admin' || user.permissions.includes(cap);
}
