import { api } from './axios';

export interface StoreAddress {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
}

export interface Store {
  _id: string;
  name: string;
  code: string;
  /** null when the franchise isn't GST-registered (yet). */
  gstin: string | null;
  maxDiscountPct?: number;
  gstEnabled?: boolean;
  phone: string;
  /** E.164 country code for the store phone, e.g. "+91". */
  dialCode?: string;
  address: StoreAddress;
  isActive: boolean;
  isHeadquarters?: boolean;
  subscription: { status: 'active' | 'revoked' };
  createdAt: string;
}

export interface CreateStoreInput {
  name: string;
  code: string;
  gstin?: string;
  maxDiscountPct?: number;
  gstEnabled?: boolean;
  phone: string;
  dialCode?: string;
  address: StoreAddress;
  owner: {
    name: string;
    email: string;
    phone: string;
    dialCode?: string;
    password: string;
  };
}

export interface UpdateStoreInput {
  name?: string;
  phone?: string;
  dialCode?: string;
  maxDiscountPct?: number;
  gstEnabled?: boolean;
  /** Send "" to clear. */
  gstin?: string;
  address?: StoreAddress;
}

export async function listStores(): Promise<Store[]> {
  const { data } = await api.get<{ success: boolean; stores: Store[] }>('/stores');
  return data.stores;
}

export async function createStore(input: CreateStoreInput): Promise<Store> {
  const { data } = await api.post<{ success: boolean; store: Store }>('/stores', input);
  return data.store;
}

export async function updateStore(id: string, input: UpdateStoreInput): Promise<Store> {
  const { data } = await api.patch<{ success: boolean; store: Store }>(`/stores/${id}`, input);
  return data.store;
}

export async function deactivateStore(id: string): Promise<Store> {
  const { data } = await api.post<{ success: boolean; store: Store }>(`/stores/${id}/deactivate`);
  return data.store;
}

export async function reactivateStore(id: string): Promise<Store> {
  const { data } = await api.post<{ success: boolean; store: Store }>(`/stores/${id}/reactivate`);
  return data.store;
}

export async function deleteStore(id: string): Promise<void> {
  await api.delete(`/stores/${id}`);
}
