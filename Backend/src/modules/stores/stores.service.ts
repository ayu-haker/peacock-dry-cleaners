import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { AuditLog } from '../audit/audit.model';
import { Customer } from '../customers/customers.model';
import { Order } from '../orders/orders.model';
import { User, type UserDoc } from '../users/users.model';
import { hashPassword } from '../users/users.service';
import { Store, isHqStore, HQ_STORE_CODE, type StoreDoc } from './stores.model';

/** The HQ / plant store's id, or null if it hasn't been created yet. */
export async function getHqStoreId(): Promise<Types.ObjectId | null> {
  const hq = await Store.findOne({ $or: [{ isHeadquarters: true }, { code: HQ_STORE_CODE }] }).select('_id');
  return hq?._id ?? null;
}

interface StoreAddressInput {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
}

export interface CreateStoreInput {
  name: string;
  code: string;
  gstin?: string | null;
  phone: string;
  /** E.164 country code for the store phone, e.g. "+91". */
  dialCode?: string;
  /** Max discount % the store's counter may give (default 20). */
  maxDiscountPct?: number;
  gstEnabled?: boolean;
  address: StoreAddressInput;
  owner: {
    name: string;
    email: string;
    phone: string;
    dialCode?: string;
    password: string;
  };
}

export interface CreateStoreResult {
  store: StoreDoc;
  owner: UserDoc;
}

/**
 * Creates a franchise store and its owner (store_manager) account together.
 * Standalone MongoDB in dev has no replica set, so this uses the
 * idempotent + compensating design AGENTS.md §7 allows as an alternative to
 * a multi-document transaction: if the owner account fails to create (e.g.
 * duplicate email), the just-created store is rolled back so it's never
 * left ownerless.
 */
export async function createStoreWithOwner(input: CreateStoreInput, createdBy: string): Promise<CreateStoreResult> {
  const store = await Store.create({
    name: input.name,
    code: input.code,
    gstin: input.gstin || null,
    phone: input.phone,
    dialCode: input.dialCode || '+91',
    ...(input.maxDiscountPct != null ? { maxDiscountPct: input.maxDiscountPct } : {}),
    ...(input.gstEnabled != null ? { gstEnabled: input.gstEnabled } : {}),
    address: input.address,
  });

  try {
    const passwordHash = await hashPassword(input.owner.password);
    const owner = await User.create({
      name: input.owner.name,
      email: input.owner.email,
      phone: input.owner.phone,
      dialCode: input.owner.dialCode || '+91',
      passwordHash,
      role: 'store_manager',
      storeId: store._id,
      createdBy,
    });

    return { store, owner };
  } catch (err) {
    await Store.deleteOne({ _id: store._id });
    throw err;
  }
}

export async function listStores(): Promise<StoreDoc[]> {
  return Store.find().sort({ createdAt: -1 });
}

export interface UpdateStoreInput {
  name?: string;
  phone?: string;
  dialCode?: string;
  /** "" or null clears it; undefined leaves it unchanged. */
  gstin?: string | null;
  maxDiscountPct?: number;
  gstEnabled?: boolean;
  address?: StoreAddressInput;
}

/**
 * Edits store profile fields. GSTIN can change here, but past invoices are
 * unaffected — they snapshot the GSTIN at issue time (AGENTS.md §6), so
 * editing only affects invoices issued from now on.
 */
// Whitelist of editable store fields — `code` is immutable (baked into order
// refs/barcodes) and subscription/isActive change only via their own endpoints.
const STORE_WRITABLE = ['name', 'phone', 'dialCode', 'maxDiscountPct', 'gstEnabled', 'address'] as const;

export async function updateStore(id: string, input: UpdateStoreInput): Promise<StoreDoc> {
  const update: Record<string, unknown> = {};
  for (const key of STORE_WRITABLE) {
    if (key in input) update[key] = (input as Record<string, unknown>)[key];
  }
  if ('gstin' in input) update.gstin = input.gstin || null;
  const store = await Store.findByIdAndUpdate(id, update, { returnDocument: 'after', runValidators: true });
  if (!store) {
    throw ApiError.notFound('Store not found');
  }
  return store;
}

/**
 * Deactivate = revoke the store's subscription and lock out its staff
 * (AGENTS.md §3: revoked stores' users fail auth; data retained for
 * reactivation). This is the safe, reversible "remove from operation" —
 * far better than destroying financial history. Reactivate reverses it.
 */
export async function setStoreActive(id: string, active: boolean, userId: string): Promise<StoreDoc> {
  const store = await Store.findById(id);
  if (!store) {
    throw ApiError.notFound('Store not found');
  }
  if (!active && isHqStore(store)) {
    throw ApiError.badRequest('The HQ / plant store cannot be deactivated.');
  }

  store.isActive = active;
  store.set('subscription', {
    status: active ? 'active' : 'revoked',
    revokedAt: active ? null : new Date(),
    revokedBy: active ? null : new Types.ObjectId(userId),
  });
  await store.save();

  // Reuse the existing login guard: login already requires isActive:true, so
  // toggling the store's staff active-flag enforces the lockout at next login
  // without a per-request DB read. NEVER touch a super_admin — HQ must not get
  // locked out just because their account happens to be attached to this store.
  await User.updateMany(
    { storeId: store._id, role: { $ne: 'super_admin' } },
    { $set: { isActive: active } },
  );

  await AuditLog.create({
    storeId: store._id,
    userId,
    action: active ? 'subscription_reactivated' : 'subscription_revoked',
    entityType: 'Store',
    entityId: store._id,
    before: null,
    after: { code: store.code, active },
  });

  return store;
}

/**
 * Hard delete is only allowed for a store that never went live (no orders,
 * no customers) — i.e. a mistake to clean up. Any store with real history
 * must be deactivated instead, so GST invoices and order records are never
 * orphaned (GUARDRAIL #4 spirit).
 */
export async function deleteStore(id: string, userId: string): Promise<void> {
  const store = await Store.findById(id);
  if (!store) {
    throw ApiError.notFound('Store not found');
  }
  if (isHqStore(store)) {
    throw ApiError.badRequest('The HQ / plant store cannot be deleted.');
  }

  const [orderCount, customerCount] = await Promise.all([
    Order.countDocuments({ storeId: store._id }),
    Customer.countDocuments({ storeId: store._id }),
  ]);

  if (orderCount > 0 || customerCount > 0) {
    throw ApiError.conflict(
      'This store has orders or customers and cannot be deleted. Deactivate it instead to preserve its records.',
    );
  }

  await User.deleteMany({ storeId: store._id });
  await Store.deleteOne({ _id: store._id });

  await AuditLog.create({
    userId,
    action: 'subscription_revoked',
    entityType: 'Store',
    entityId: store._id,
    before: { code: store.code, name: store.name },
    after: null,
  });
}
