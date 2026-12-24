import { api } from './axios';

export type AddonScope = 'global' | 'store';

export interface Addon {
  _id: string;
  scope: AddonScope;
  name: string;
  /** Integer paise. */
  pricePaise: number;
}

/** The pick list for the current user: all HQ (global) add-ons + their own store's. */
export async function listAddons(): Promise<Addon[]> {
  const { data } = await api.get<{ success: boolean; addons: Addon[] }>('/addons');
  return data.addons;
}

export async function createAddon(input: { name: string; pricePaise: number }): Promise<Addon> {
  const { data } = await api.post<{ success: boolean; addon: Addon }>('/addons', input);
  return data.addon;
}

export async function deleteAddon(id: string): Promise<void> {
  await api.delete(`/addons/${id}`);
}
