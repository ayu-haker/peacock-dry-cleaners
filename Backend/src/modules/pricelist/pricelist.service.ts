import { ApiError } from '../../utils/ApiError';
import { rupeesToPaise } from '../../utils/money';
import { AuditLog } from '../audit/audit.model';
import {
  PriceListCategory,
  type PriceListCategoryDoc,
  type PriceListService,
} from './pricelistCategory.model';
import {
  PriceListItem,
  DEFAULT_GST_RATE,
  DEFAULT_SAC_BY_SERVICE,
  type PriceListItemDoc,
  type PricingMode,
} from './pricelistItem.model';

export async function listCategories(service?: PriceListService): Promise<PriceListCategoryDoc[]> {
  const filter = service ? { service, isActive: true } : { isActive: true };
  return PriceListCategory.find(filter).sort({ service: 1, sortOrder: 1 });
}

export async function listItems(categoryId: string): Promise<PriceListItemDoc[]> {
  return PriceListItem.find({ categoryId, isActive: true }).sort({ name: 1 });
}

export interface VariantInput {
  label: string;
  /** Rupees — converted to paise. */
  price: number;
}

export interface CreateItemInput {
  categoryId: string;
  name: string;
  pricingMode: PricingMode;
  variants?: VariantInput[];
  /** per_piece: physical garments per unit (a "2 Pc Suit" = 2). Default 1. */
  pieceCount?: number;
  /** per_piece: optional name per piece, aligned to pieceCount (e.g. ["Choli","Lehanga","Dupatta"]). */
  pieceLabels?: string[];
  /** Rupees per kg — converted to paise. Required when pricingMode is per_kg. */
  ratePerKg?: number;
  minKg?: number;
  sacCode?: string;
  gstRate?: number;
}

/** Normalise the per-piece count + labels: labels drive the count when present. */
function piecesFrom(pieceCount: number | undefined, pieceLabels: string[] | undefined): { count: number; labels: string[] } {
  const labels = (pieceLabels ?? []).map((l) => (l ?? '').trim());
  const count = Math.max(1, Math.min(50, pieceCount ?? labels.length ?? 1));
  // Align labels to the count (pad with '' / truncate), and drop a trailing all-blank list.
  const aligned = Array.from({ length: count }, (_, i) => labels[i] ?? '');
  return { count, labels: aligned.some((l) => l) ? aligned : [] };
}

function buildVariants(variants: VariantInput[] | undefined): Array<{ label: string; pricePaise: number }> {
  return (variants ?? []).map((v) => ({ label: v.label.trim(), pricePaise: rupeesToPaise(v.price) }));
}

/** Rejects a payload whose pricing fields don't match its mode, with a clear 400. */
function assertPricingShape(mode: PricingMode, variants: VariantInput[] | undefined, ratePerKg: number | undefined): void {
  if (mode === 'per_piece') {
    if (!variants || variants.length === 0) {
      throw ApiError.badRequest('A per-piece item needs at least one price variant');
    }
  } else if (ratePerKg == null) {
    throw ApiError.badRequest('A per-kg item needs a per-kg rate');
  }
}

export async function createItem(input: CreateItemInput, userId: string): Promise<PriceListItemDoc> {
  const category = await PriceListCategory.findById(input.categoryId);
  if (!category) {
    throw ApiError.badRequest('Unknown category');
  }

  assertPricingShape(input.pricingMode, input.variants, input.ratePerKg);

  const item = await PriceListItem.create({
    categoryId: input.categoryId,
    name: input.name,
    pricingMode: input.pricingMode,
    variants: input.pricingMode === 'per_piece' ? buildVariants(input.variants) : [],
    pieceCount: input.pricingMode === 'per_piece' ? piecesFrom(input.pieceCount, input.pieceLabels).count : 1,
    pieceLabels: input.pricingMode === 'per_piece' ? piecesFrom(input.pieceCount, input.pieceLabels).labels : [],
    ratePerKg: input.pricingMode === 'per_kg' ? rupeesToPaise(input.ratePerKg!) : null,
    minKg: input.pricingMode === 'per_kg' ? (input.minKg ?? null) : null,
    sacCode: input.sacCode ?? DEFAULT_SAC_BY_SERVICE[category.service as PriceListService],
    gstRate: input.gstRate ?? DEFAULT_GST_RATE,
    createdBy: userId,
  });

  await AuditLog.create({
    userId,
    action: 'pricelist_price_edit',
    entityType: 'PriceListItem',
    entityId: item._id,
    before: null,
    after: item.toObject(),
  });

  return item;
}

export interface UpdateItemInput {
  name?: string;
  pricingMode?: PricingMode;
  variants?: VariantInput[];
  pieceCount?: number;
  pieceLabels?: string[];
  ratePerKg?: number;
  minKg?: number;
  sacCode?: string;
  gstRate?: number;
  isActive?: boolean;
}

export async function updateItem(
  itemId: string,
  input: UpdateItemInput,
  userId: string,
): Promise<PriceListItemDoc> {
  const item = await PriceListItem.findById(itemId);
  if (!item) {
    throw ApiError.notFound('Item not found');
  }

  const before = item.toObject();

  if (input.name !== undefined) item.name = input.name;
  if (input.sacCode !== undefined) item.sacCode = input.sacCode;
  if (input.gstRate !== undefined) item.gstRate = input.gstRate;
  if (input.isActive !== undefined) item.isActive = input.isActive;

  // Mode and its pricing fields move together, so recompute the whole pricing
  // shape when any of them is present.
  const nextMode = input.pricingMode ?? (item.pricingMode as PricingMode);
  const touchesPricing =
    input.pricingMode !== undefined ||
    input.variants !== undefined ||
    input.pieceCount !== undefined ||
    input.pieceLabels !== undefined ||
    input.ratePerKg !== undefined ||
    input.minKg !== undefined;

  if (touchesPricing) {
    const nextVariants = input.variants ?? item.variants.map((v) => ({ label: v.label, price: v.pricePaise / 100 }));
    const nextRate = input.ratePerKg ?? (item.ratePerKg != null ? item.ratePerKg / 100 : undefined);
    assertPricingShape(nextMode, nextMode === 'per_piece' ? nextVariants : undefined, nextMode === 'per_kg' ? nextRate : undefined);

    item.pricingMode = nextMode;
    if (nextMode === 'per_piece') {
      item.set('variants', buildVariants(nextVariants));
      const nextCount = input.pieceCount ?? item.pieceCount ?? 1;
      const nextLabels = input.pieceLabels ?? (item.pieceLabels as string[] | undefined);
      const pieces = piecesFrom(nextCount, nextLabels);
      item.pieceCount = pieces.count;
      item.set('pieceLabels', pieces.labels);
      item.ratePerKg = null;
      item.minKg = null;
    } else {
      item.set('variants', []);
      item.pieceCount = 1;
      item.set('pieceLabels', []);
      item.ratePerKg = rupeesToPaise(nextRate!);
      item.minKg = input.minKg ?? item.minKg ?? null;
    }
  }

  item.updatedBy = userId as unknown as PriceListItemDoc['updatedBy'];
  await item.save();

  await AuditLog.create({
    userId,
    action: 'pricelist_price_edit',
    entityType: 'PriceListItem',
    entityId: item._id,
    before,
    after: item.toObject(),
  });

  return item;
}

export async function deleteItem(itemId: string, userId: string): Promise<void> {
  const item = await PriceListItem.findById(itemId);
  if (!item) {
    throw ApiError.notFound('Item not found');
  }

  const before = item.toObject();
  await PriceListItem.deleteOne({ _id: itemId });

  // Deleting a price list item is safe for history — orders/invoices
  // snapshot price+SAC+GST at creation time and never dereference the live
  // price list (GUARDRAIL #3).
  await AuditLog.create({
    userId,
    action: 'pricelist_price_edit',
    entityType: 'PriceListItem',
    entityId: item._id,
    before,
    after: null,
  });
}
