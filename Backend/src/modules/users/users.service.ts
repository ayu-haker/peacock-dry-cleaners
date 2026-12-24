import argon2 from 'argon2';
import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { signSessionToken } from '../../utils/jwt';
import { AuditLog } from '../audit/audit.model';
import { Store, HQ_STORE_CODE, isHqStore } from '../stores/stores.model';
import {
  User,
  effectiveCaps,
  CAPABILITIES,
  ROLE_DEFAULT_CAPS,
  type Capability,
  type UserDoc,
  type UserRole,
} from './users.model';

/** The acting user's identity for authorisation decisions (from req.user). */
interface Actor {
  id: string;
  role: UserRole;
  storeId: string | null;
  permissions: Capability[];
}

export interface LoginResult {
  token: string;
  user: Pick<UserDoc, 'name' | 'email' | 'role' | 'storeId'> & { id: string; permissions: Capability[] };
}

export async function login(email: string, password: string): Promise<LoginResult> {
  const user = await User.findOne({ email: email.toLowerCase(), isActive: true }).select('+passwordHash');
  if (!user) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const passwordMatches = await argon2.verify(user.passwordHash, password);
  if (!passwordMatches) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  user.lastLoginAt = new Date();
  await user.save();

  const token = signSessionToken({
    id: user._id.toString(),
    role: user.role,
    storeId: user.storeId ? user.storeId.toString() : null,
  });

  return {
    token,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      storeId: user.storeId,
      permissions: effectiveCaps(user),
    },
  };
}

export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain);
}

export interface StoreUserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserDoc['role'];
  isActive: boolean;
  lastLoginAt: Date | null;
}

/** Staff accounts attached to a store — HQ uses this to pick whose password to reset. */
export async function listStoreUsers(storeId: string): Promise<StoreUserRow[]> {
  const users = await User.find({ storeId }).sort({ role: 1, name: 1 });
  return users.map((u) => ({
    id: u._id.toString(),
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    lastLoginAt: u.lastLoginAt ?? null,
  }));
}

/**
 * HQ sets a new password for a store user who has locked themselves out.
 * Restricted to store-scoped accounts: an HQ admin can rescue a franchise
 * owner, but can't take over another HQ admin's account through this path.
 *
 * Note: sessions are stateless JWTs, so an already-signed-in session on the
 * old password survives until it expires. That's acceptable for a
 * forgot-password rescue (the account isn't compromised); locking a user out
 * immediately is what store deactivation is for.
 */
export async function resetUserPassword(
  targetUserId: string,
  newPassword: string,
  actor: Actor,
): Promise<StoreUserRow> {
  const user = await User.findById(targetUserId);
  if (!user) {
    throw ApiError.notFound('User not found');
  }
  if (user.role === 'super_admin') {
    throw ApiError.forbidden('HQ admin passwords cannot be reset from here');
  }
  // A store manages its own users' passwords. HQ keeps a cross-store break-glass
  // to rescue a locked-out franchise; a store manager is held to their own store.
  if (actor.role !== 'super_admin' && user.storeId?.toString() !== actor.storeId) {
    throw ApiError.forbidden('You can only reset passwords for your own store.');
  }

  user.passwordHash = await hashPassword(newPassword);
  await user.save();

  await AuditLog.create({
    storeId: user.storeId,
    userId: actor.id,
    action: 'password_reset',
    entityType: 'User',
    entityId: user._id,
    before: null,
    // Never log the password itself — only that a reset happened, and to whom.
    after: { email: user.email, role: user.role },
  });

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ?? null,
  };
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserDoc['role'];
  permissions: Capability[];
  storeId: string | null;
  storeName: string | null;
  storeCode: string | null;
  /** True for HQ operators: the super_admin owner, or a user based at the HQ/plant store. Gates the Scan page. */
  atHq: boolean;
  avatarUrl: string | null;
}

/** Full, DB-backed profile (name/email/phone/store + avatar). Powers the profile page and hydrates the session on load. */
export async function getProfile(userId: string): Promise<UserProfile> {
  const user = await User.findById(userId).select('+avatarUrl');
  if (!user) {
    throw ApiError.notFound('User not found');
  }

  let storeName: string | null = null;
  let storeCode: string | null = null;
  // HQ operator = the super_admin owner, or a user based at the HQ/plant store.
  let atHq = user.role === 'super_admin';
  if (user.storeId) {
    const store = await Store.findById(user.storeId);
    storeName = store?.name ?? null;
    storeCode = store?.code ?? null;
    if (store && isHqStore(store)) atHq = true;
  }

  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    permissions: effectiveCaps(user),
    storeId: user.storeId ? user.storeId.toString() : null,
    storeName,
    storeCode,
    atHq,
    avatarUrl: user.avatarUrl ?? null,
  };
}

/**
 * Updates only the caller's own avatar — the one field a store user may
 * change on their account (name/email/phone/store stay HQ-controlled). Pass
 * null to clear it.
 */
export async function updateOwnAvatar(userId: string, avatarUrl: string | null): Promise<UserProfile> {
  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.notFound('User not found');
  }
  user.avatarUrl = avatarUrl;
  await user.save();
  return getProfile(userId);
}

export interface UpdateOwnProfileInput {
  name?: string;
  email?: string;
  phone?: string;
}

/**
 * Lets a user edit their own name / email / phone. Gated to HQ at the route
 * (store users are HQ-managed — they can only change their avatar). A duplicate
 * email surfaces as a 409 from the central error handler.
 */
export async function updateOwnProfile(userId: string, input: UpdateOwnProfileInput): Promise<UserProfile> {
  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.notFound('User not found');
  }
  if (input.name !== undefined) user.name = input.name;
  if (input.email !== undefined) user.email = input.email.toLowerCase();
  if (input.phone !== undefined) user.phone = input.phone;
  await user.save();

  await AuditLog.create({
    storeId: user.storeId,
    userId,
    action: 'profile_updated',
    entityType: 'User',
    entityId: user._id,
    before: null,
    after: { name: user.name, email: user.email, phone: user.phone },
  });

  return getProfile(userId);
}

/** Changes the caller's own password — requires the current one. Never logs the password. */
export async function changeOwnPassword(
  userId: string,
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw ApiError.notFound('User not found');
  }
  const matches = await argon2.verify(user.passwordHash, currentPassword);
  if (!matches) {
    throw ApiError.badRequest('Current password is incorrect');
  }
  user.passwordHash = await hashPassword(newPassword);
  await user.save();

  await AuditLog.create({
    storeId: user.storeId,
    userId,
    action: 'password_changed',
    entityType: 'User',
    entityId: user._id,
    before: null,
    after: { email: user.email, self: true },
  });
}

// --- User management (Users tab) ---------------------------------------------

export interface UserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  dialCode: string;
  role: UserRole;
  /** Effective capabilities (custom ticks, or role defaults if none set). */
  permissions: Capability[];
  isActive: boolean;
  storeId: string | null;
  lastLoginAt: Date | null;
}

function toUserRow(u: UserDoc): UserRow {
  return {
    id: u._id.toString(),
    name: u.name,
    email: u.email,
    phone: u.phone,
    dialCode: u.dialCode ?? '+91',
    role: u.role,
    permissions: effectiveCaps(u),
    isActive: u.isActive,
    storeId: u.storeId ? u.storeId.toString() : null,
    lastLoginAt: u.lastLoginAt ?? null,
  };
}

/** The HQ / plant store's id, or null if it hasn't been created yet. */
async function getHqStoreId(): Promise<Types.ObjectId | null> {
  const hq = await Store.findOne({ $or: [{ isHeadquarters: true }, { code: HQ_STORE_CODE }] }).select('_id');
  return hq?._id ?? null;
}

/**
 * Users the actor manages in the Users tab — their own centre only. A store's
 * users are the store's property, so HQ (super_admin) sees just the HQ / plant
 * centre's staff plus the HQ admin accounts, never other stores' users; a store
 * manager sees only their own store. HQ's reach into another store's users is
 * limited to the Stores tab break-glass (seed a new store's owner, reset a
 * locked-out password).
 */
export async function listUsers(actor: Actor): Promise<UserRow[]> {
  let filter: Record<string, unknown>;
  if (actor.role === 'super_admin') {
    const hqStoreId = await getHqStoreId();
    filter = hqStoreId ? { $or: [{ storeId: hqStoreId }, { role: 'super_admin' }] } : { role: 'super_admin' };
  } else {
    filter = { storeId: actor.storeId };
  }
  const users = await User.find(filter).sort({ role: 1, name: 1 });
  return users.map(toUserRow);
}

/** Capabilities the actor is allowed to grant (HQ: all; others: only what they hold). */
function grantableCaps(actor: Actor, requested: string[] | undefined, role: UserRole): Capability[] {
  const valid = (requested ?? ROLE_DEFAULT_CAPS[role]).filter((c): c is Capability =>
    (CAPABILITIES as readonly string[]).includes(c),
  );
  const unique = [...new Set(valid)];
  const scoped = actor.role === 'super_admin' ? unique : unique.filter((c) => actor.permissions.includes(c));
  // manage_stores is HQ-only (the stores router is super_admin-gated), so never
  // grant it to a store-level user — it would only show a dead nav tab that 403s.
  return role === 'super_admin' ? scoped : scoped.filter((c) => c !== 'manage_stores');
}

export interface CreateUserInput {
  name: string;
  email: string;
  phone: string;
  dialCode?: string;
  password: string;
  role: UserRole;
  permissions?: string[];
  storeId?: string | null;
}

export async function createUser(input: CreateUserInput, actor: Actor): Promise<UserRow> {
  const isHq = actor.role === 'super_admin';
  if (input.role === 'super_admin' && !isHq) {
    throw ApiError.forbidden('Only HQ can create an HQ admin.');
  }

  // Centre: HQ creates staff for the HQ / plant centre only; a store manager
  // adds to their own store. Seeding another store's first owner is done on the
  // Stores tab (createStore), not here — a store's users are its own property.
  let storeId: Types.ObjectId | null = null;
  if (input.role !== 'super_admin') {
    if (isHq) {
      const hqStoreId = await getHqStoreId();
      if (!hqStoreId) throw ApiError.badRequest('The HQ / plant store does not exist yet.');
      storeId = hqStoreId;
    } else {
      if (!actor.storeId) throw ApiError.badRequest('A store is required for this user.');
      storeId = new Types.ObjectId(actor.storeId);
    }
  }

  const permissions = grantableCaps(actor, input.permissions, input.role);
  if (permissions.length === 0) {
    throw ApiError.badRequest('Give the user at least one access that you also have.');
  }

  const user = await User.create({
    name: input.name,
    email: input.email.toLowerCase(),
    phone: input.phone,
    dialCode: input.dialCode || '+91',
    passwordHash: await hashPassword(input.password),
    role: input.role,
    permissions,
    storeId,
    createdBy: new Types.ObjectId(actor.id),
  });

  await AuditLog.create({
    storeId: user.storeId,
    userId: actor.id,
    action: 'user_created',
    entityType: 'User',
    entityId: user._id,
    before: null,
    after: { email: user.email, role: user.role, permissions },
  });

  return toUserRow(user);
}

export interface UpdateUserInput {
  name?: string;
  phone?: string;
  permissions?: string[];
  isActive?: boolean;
}

export async function updateUser(id: string, input: UpdateUserInput, actor: Actor): Promise<UserRow> {
  const user = await User.findById(id);
  if (!user) throw ApiError.notFound('User not found');

  // The HQ owner account is protected — no one can edit, re-scope or deactivate it
  // here (it manages its own profile/password via the self-service routes). This
  // guarantees the owner can never be accidentally locked out.
  if (user.role === 'super_admin') {
    throw ApiError.forbidden('HQ admin accounts are protected and cannot be changed here.');
  }

  // Each centre edits only its own staff. HQ is limited to the HQ / plant
  // centre — it can't edit another store's users (that's the store's own job);
  // its only cross-store reach is the Stores tab password reset.
  const isHq = actor.role === 'super_admin';
  if (isHq) {
    const hqStoreId = await getHqStoreId();
    if (!hqStoreId || user.storeId?.toString() !== hqStoreId.toString()) {
      throw ApiError.forbidden('A store manages its own users. Use the Stores tab to reset a locked-out password.');
    }
  } else if (user.storeId?.toString() !== actor.storeId) {
    throw ApiError.forbidden('Not your store.');
  }
  if (user._id.toString() === actor.id && input.isActive === false) {
    throw ApiError.badRequest('You cannot deactivate your own account.');
  }

  const before = { permissions: user.permissions, isActive: user.isActive };
  if (input.name !== undefined) user.name = input.name;
  if (input.phone !== undefined) user.phone = input.phone;
  if (input.isActive !== undefined) user.isActive = input.isActive;
  if (input.permissions) {
    const granted = grantableCaps(actor, input.permissions, user.role);
    if (granted.length === 0) throw ApiError.badRequest('Give the user at least one access that you also have.');
    // Replace only the caps this actor can grant; preserve any the user already
    // holds that the actor can't see/grant (e.g. a manager without view_money
    // editing a worker must not silently strip the worker's view_money).
    const kept = (user.permissions as Capability[]).filter(
      (c) => actor.role !== 'super_admin' && !actor.permissions.includes(c),
    );
    user.set('permissions', [...new Set([...kept, ...granted])]);
  }
  await user.save();

  await AuditLog.create({
    storeId: user.storeId,
    userId: actor.id,
    action: 'user_updated',
    entityType: 'User',
    entityId: user._id,
    before,
    after: { permissions: user.permissions, isActive: user.isActive },
  });

  return toUserRow(user);
}
