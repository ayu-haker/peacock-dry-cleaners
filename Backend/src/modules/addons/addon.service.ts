import { Types } from 'mongoose';
import { ApiError } from '../../utils/ApiError';
import { Addon, type AddonDoc, type AddonScope } from './addon.model';

export interface AddonView {
  _id: string;
  scope: AddonScope;
  name: string;
  /** Integer paise. */
  pricePaise: number;
}

function toView(a: AddonDoc): AddonView {
  return { _id: a._id.toString(), scope: a.scope as AddonScope, name: a.name, pricePaise: a.pricePaise };
}

/**
 * The add-on pick list for a user: every global (HQ) add-on, plus the user's
 * own store add-ons. super_admin has no store, so they see the globals they
 * manage. Tenancy comes from the session store id, never from client input
 * (GUARDRAIL #7).
 */
export async function listAddons(storeId: string | null): Promise<AddonView[]> {
  const or: Record<string, unknown>[] = [{ scope: 'global' }];
  if (storeId) or.push({ scope: 'store', storeId: new Types.ObjectId(storeId) });
  const addons = await Addon.find({ active: true, $or: or }).sort({ scope: 1, name: 1 });
  return addons.map(toView);
}

export interface CreateAddonInput {
  name: string;
  /** Integer paise. */
  pricePaise: number;
}

/**
 * super_admin builds the shared HQ catalog (global); a store manager builds
 * their own store's list. Scope is derived from the role — never trusted from
 * the client.
 */
export async function createAddon(
  input: CreateAddonInput,
  role: string | undefined,
  storeId: string | null,
  userId: string,
): Promise<AddonView> {
  const name = input.name?.trim();
  if (!name) throw ApiError.badRequest('Add-on name is required');
  const pricePaise = Math.round(Number(input.pricePaise));
  if (!Number.isFinite(pricePaise) || pricePaise < 0) throw ApiError.badRequest('Invalid add-on price');

  const scope: AddonScope = role === 'super_admin' ? 'global' : 'store';
  if (scope === 'store' && !storeId) throw ApiError.badRequest('Only a store user can add a store add-on');

  const addon = await Addon.create({
    scope,
    storeId: scope === 'store' ? new Types.ObjectId(storeId as string) : null,
    name,
    pricePaise,
    createdBy: new Types.ObjectId(userId),
  });
  return toView(addon);
}

/**
 * Removes a catalog entry. HQ owns global add-ons; a store manager may only
 * remove their own store's. Hard delete is safe because every order snapshots
 * the add-on's name + price onto its line at creation.
 */
export async function deleteAddon(id: string, role: string | undefined, storeId: string | null): Promise<void> {
  const addon = await Addon.findById(id);
  if (!addon) throw ApiError.notFound('Add-on not found');

  if (addon.scope === 'global') {
    if (role !== 'super_admin') throw ApiError.forbidden('Only HQ can remove a shared add-on');
  } else if (role !== 'super_admin' && (!storeId || addon.storeId?.toString() !== storeId)) {
    throw ApiError.forbidden('You can only remove your own store add-ons');
  }

  await addon.deleteOne();
}
