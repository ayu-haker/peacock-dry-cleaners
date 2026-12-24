import type { QueryFilter } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { customerCounterKey, nextSequence } from '../../utils/counter';
import { escapeRegExp } from '../../utils/regex';
import { Store } from '../stores/stores.model';
import { Customer, type CustomerDoc, type CustomerSource, type CustomerStatus } from './customers.model';

export interface ListCustomersParams {
  search?: string;
  page?: number;
  limit?: number;
}

export interface ListCustomersResult {
  customers: CustomerDoc[];
  total: number;
  page: number;
  limit: number;
}

export async function listCustomers(
  storeFilter: Record<string, unknown>,
  params: ListCustomersParams,
): Promise<ListCustomersResult> {
  const page = params.page ?? 1;
  const limit = Math.min(params.limit ?? 20, 100);

  const filter: QueryFilter<CustomerDoc> = { ...storeFilter };
  if (params.search) {
    const pattern = new RegExp(escapeRegExp(params.search), 'i');
    filter.$or = [{ name: pattern }, { phone: pattern }, { email: pattern }, { customerCode: pattern }];
  }

  const [customers, total] = await Promise.all([
    Customer.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Customer.countDocuments(filter),
  ]);

  return { customers, total, page, limit };
}

export interface CreateCustomerInput {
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

export async function createCustomer(
  storeId: string,
  input: CreateCustomerInput,
  createdBy: string,
): Promise<CustomerDoc> {
  const store = await Store.findById(storeId);
  if (!store) {
    throw ApiError.badRequest('Store not found');
  }

  const seq = await nextSequence(customerCounterKey(storeId));
  const customerCode = `${store.code}-C${String(seq).padStart(5, '0')}`;

  // Explicit whitelist — never spread raw req.body into Mongoose, or a client
  // could set protected fields like walletBalance (mass assignment).
  return Customer.create({
    name: input.name,
    phone: input.phone,
    dialCode: input.dialCode || '+91',
    email: input.email ?? null,
    address: input.address ?? null,
    city: input.city ?? null,
    state: input.state ?? null,
    pincode: input.pincode ?? null,
    gstNo: input.gstNo ?? null,
    defaultDiscountPct: input.defaultDiscountPct ?? 0,
    source: input.source,
    referredBy: input.referredBy ?? null,
    storeId,
    customerCode,
    createdBy,
  });
}

/** Fields a client may set on a customer — everything else (walletBalance, storeId, customerCode) is server-owned. */
const CUSTOMER_WRITABLE = [
  'name',
  'phone',
  'dialCode',
  'email',
  'address',
  'city',
  'state',
  'pincode',
  'gstNo',
  'defaultDiscountPct',
  'source',
  'referredBy',
  'status',
] as const;

export interface UpdateCustomerInput extends Partial<CreateCustomerInput> {
  status?: CustomerStatus;
}

export async function updateCustomer(
  id: string,
  storeFilter: Record<string, unknown>,
  input: UpdateCustomerInput,
): Promise<CustomerDoc> {
  // Whitelist the fields a client may change (no walletBalance etc.).
  const update: Record<string, unknown> = {};
  for (const key of CUSTOMER_WRITABLE) {
    if (key in input) update[key] = (input as Record<string, unknown>)[key];
  }
  const customer = await Customer.findOneAndUpdate({ _id: id, ...storeFilter }, update, {
    new: true,
    runValidators: true,
  });
  if (!customer) {
    throw ApiError.notFound('Customer not found');
  }
  return customer;
}

export async function getCustomer(id: string, storeFilter: Record<string, unknown>): Promise<CustomerDoc> {
  const customer = await Customer.findOne({ _id: id, ...storeFilter });
  if (!customer) {
    throw ApiError.notFound('Customer not found');
  }
  return customer;
}
