import { api } from './axios';

export const CUSTOMER_SOURCES = ['walk_in', 'social_media', 'referred'] as const;
export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];

export const CUSTOMER_SOURCE_LABELS: Record<CustomerSource, string> = {
  walk_in: 'Walk in',
  social_media: 'Social Media',
  referred: 'Referred by someone',
};

export type CustomerStatus = 'active' | 'inactive';

export interface Customer {
  _id: string;
  /** Unique per store, e.g. "NL02-C00007" — never reused, never renumbered. */
  customerCode: string;
  name: string;
  phone: string;
  /** E.164 country calling code, e.g. "+91". */
  dialCode?: string;
  email: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  gstNo: string | null;
  defaultDiscountPct?: number;
  walletBalance?: number;
  source: CustomerSource;
  referredBy: string | null;
  status: CustomerStatus;
  createdAt: string;
}

export interface CustomerInput {
  name: string;
  phone: string;
  dialCode?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  gstNo?: string;
  defaultDiscountPct?: number;
  source: CustomerSource;
  referredBy?: string;
}

export interface ListCustomersResult {
  customers: Customer[];
  total: number;
  page: number;
  limit: number;
}

export interface ListCustomersParams {
  search?: string;
  page?: number;
  limit?: number;
}

/** Server-paginated. `signal` cancels an in-flight request (AGENTS.md §11). */
export async function listCustomers(
  params: ListCustomersParams = {},
  signal?: AbortSignal,
): Promise<ListCustomersResult> {
  const { data } = await api.get<{ success: boolean } & ListCustomersResult>('/customers', { params, signal });
  return data;
}

export async function getCustomer(id: string): Promise<Customer> {
  const { data } = await api.get<{ success: boolean; customer: Customer }>(`/customers/${id}`);
  return data.customer;
}

export async function createCustomer(input: CustomerInput): Promise<Customer> {
  const { data } = await api.post<{ success: boolean; customer: Customer }>('/customers', input);
  return data.customer;
}

export async function updateCustomer(
  id: string,
  input: Partial<CustomerInput> & { status?: CustomerStatus },
): Promise<Customer> {
  const { data } = await api.patch<{ success: boolean; customer: Customer }>(`/customers/${id}`, input);
  return data.customer;
}
