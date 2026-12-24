import { api } from './axios';

export type UserRole = 'super_admin' | 'store_manager' | 'counter_staff' | 'rider';

export type Capability =
  | 'manage_orders'
  | 'manage_customers'
  | 'view_money'
  | 'manage_pricelist'
  | 'manage_stores'
  | 'manage_users';

/** Full profile held in AuthContext — hydrated from GET /auth/profile. */
export interface SessionUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  /** Effective capabilities (custom ticks, or role defaults). */
  permissions: Capability[];
  storeId: string | null;
  storeName: string | null;
  storeCode: string | null;
  /** HQ operator (owner, or based at the HQ/plant store) — may use the Scan page. */
  atHq?: boolean;
  avatarUrl: string | null;
}

export async function login(email: string, password: string): Promise<void> {
  await api.post('/auth/login', { email, password });
}

export async function logout(): Promise<void> {
  await api.post('/auth/logout');
}

/** Returns null when there's no valid session. */
export async function fetchProfile(): Promise<SessionUser | null> {
  const { data } = await api.get<{ success: boolean; profile: SessionUser }>('/auth/profile');
  return data.profile;
}

/** Store users may change only their own photo; pass null to clear it. */
export async function updateAvatar(avatarUrl: string | null): Promise<SessionUser> {
  const { data } = await api.patch<{ success: boolean; profile: SessionUser }>('/auth/profile/avatar', {
    avatarUrl,
  });
  return data.profile;
}

/** HQ-only: edit own name / email / phone. */
export async function updateProfile(input: { name?: string; email?: string; phone?: string }): Promise<SessionUser> {
  const { data } = await api.patch<{ success: boolean; profile: SessionUser }>('/auth/profile', input);
  return data.profile;
}

/** HQ-only: change own password (requires the current one). */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await api.post('/auth/change-password', { currentPassword, newPassword });
}
