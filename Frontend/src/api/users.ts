import { api } from './axios';
import type { Capability, UserRole } from './auth';

export interface StoreUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
}

/** HQ only — staff accounts attached to a store. */
export async function listStoreUsers(storeId: string): Promise<StoreUser[]> {
  const { data } = await api.get<{ success: boolean; users: StoreUser[] }>(`/auth/stores/${storeId}/users`);
  return data.users;
}

/** HQ only — set a new password for a locked-out store user. */
export async function resetUserPassword(userId: string, password: string): Promise<StoreUser> {
  const { data } = await api.post<{ success: boolean; user: StoreUser }>(`/auth/users/${userId}/reset-password`, {
    password,
  });
  return data.user;
}

// --- Users tab (create + manage access) --------------------------------------

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  dialCode: string;
  role: UserRole;
  permissions: Capability[];
  isActive: boolean;
  storeId: string | null;
  lastLoginAt: string | null;
}

export async function listUsers(): Promise<ManagedUser[]> {
  const { data } = await api.get<{ success: boolean; users: ManagedUser[] }>('/auth/users');
  return data.users;
}

export interface CreateUserInput {
  name: string;
  email: string;
  phone: string;
  dialCode?: string;
  password: string;
  role: UserRole;
  permissions: Capability[];
  storeId?: string;
}

export async function createUser(input: CreateUserInput): Promise<ManagedUser> {
  const { data } = await api.post<{ success: boolean; user: ManagedUser }>('/auth/users', input);
  return data.user;
}

export async function updateUser(
  id: string,
  input: { permissions?: Capability[]; isActive?: boolean; name?: string; phone?: string },
): Promise<ManagedUser> {
  const { data } = await api.patch<{ success: boolean; user: ManagedUser }>(`/auth/users/${id}`, input);
  return data.user;
}
