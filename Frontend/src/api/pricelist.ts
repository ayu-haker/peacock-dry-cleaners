import { api } from './axios';

export const PRICELIST_SERVICES = ['laundry', 'dry_cleaning', 'steam_iron'] as const;
export type PriceListService = (typeof PRICELIST_SERVICES)[number];

export const PRICELIST_SERVICE_LABELS: Record<PriceListService, string> = {
  laundry: 'Laundry',
  dry_cleaning: 'Dry cleaning',
  steam_iron: 'Steam Iron',
};

export const PRICING_MODES = ['per_piece', 'per_kg'] as const;
export type PricingMode = (typeof PRICING_MODES)[number];

/** Mirrors the backend default (Backend/src/modules/pricelist/pricelistItem.model.ts) — just a form pre-fill. */
export const DEFAULT_SAC_BY_SERVICE: Record<PriceListService, string> = {
  laundry: '999713',
  dry_cleaning: '999712',
  steam_iron: '999714',
};

export interface PriceListCategory {
  _id: string;
  service: PriceListService;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface PriceVariant {
  _id: string;
  label: string;
  /** Integer paise. */
  pricePaise: number;
}

export interface PriceListItem {
  _id: string;
  categoryId: string;
  name: string;
  pricingMode: PricingMode;
  /** per-piece: one or more size/quality options. Empty for per-kg. */
  variants: PriceVariant[];
  /** per-piece: physical garments per unit (a "2 Pc Suit" = 2). Default 1. */
  pieceCount?: number;
  /** per-piece: name per piece aligned to pieceCount (e.g. ["Choli","Lehanga","Dupatta"]). */
  pieceLabels?: string[];
  /** per-kg: price for one kilogram, integer paise. null for per-piece. */
  ratePerKg: number | null;
  /** per-kg: advisory minimum weight. */
  minKg: number | null;
  sacCode: string;
  gstRate: number;
  isActive: boolean;
}

export interface VariantInput {
  label: string;
  /** Rupees — the API converts to paise. */
  price: number;
}

export interface PriceListItemInput {
  name: string;
  pricingMode: PricingMode;
  /** per-piece. */
  variants?: VariantInput[];
  /** per-piece: physical garments per unit (a "2 Pc Suit" = 2). Default 1. */
  pieceCount?: number;
  /** per-piece: name per piece aligned to pieceCount (e.g. ["Choli","Lehanga","Dupatta"]). */
  pieceLabels?: string[];
  /** per-kg: rupees per kg — the API converts to paise. */
  ratePerKg?: number;
  minKg?: number;
  sacCode?: string;
  gstRate?: number;
}

export async function listCategories(): Promise<PriceListCategory[]> {
  const { data } = await api.get<{ success: boolean; categories: PriceListCategory[] }>('/pricelist/categories');
  return data.categories;
}

export async function listItems(categoryId: string): Promise<PriceListItem[]> {
  const { data } = await api.get<{ success: boolean; items: PriceListItem[] }>('/pricelist/items', {
    params: { categoryId },
  });
  return data.items;
}

export async function createItem(categoryId: string, input: PriceListItemInput): Promise<PriceListItem> {
  const { data } = await api.post<{ success: boolean; item: PriceListItem }>('/pricelist/items', {
    categoryId,
    ...input,
  });
  return data.item;
}

export async function updateItem(itemId: string, input: Partial<PriceListItemInput>): Promise<PriceListItem> {
  const { data } = await api.patch<{ success: boolean; item: PriceListItem }>(`/pricelist/items/${itemId}`, input);
  return data.item;
}

export async function deleteItem(itemId: string): Promise<void> {
  await api.delete(`/pricelist/items/${itemId}`);
}
