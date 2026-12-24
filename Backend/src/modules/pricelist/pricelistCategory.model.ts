import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * The three top-level services the master price list is organized under.
 * Each maps to a tab of categories in the UI (e.g. Laundry -> Wash & Iron,
 * Wash & Fold, Steam Iron, Premium laundry).
 */
export const PRICELIST_SERVICES = ['laundry', 'dry_cleaning', 'steam_iron'] as const;
export type PriceListService = (typeof PRICELIST_SERVICES)[number];

/**
 * A category is a tab within a service (e.g. "Men" under Dry Cleaning).
 * Modeled as data, not a hardcoded enum, so HQ can add/rename/reorder
 * categories later without a code change — see AGENTS.md §1 (one
 * HQ-controlled master price list) and the "scalable" ask this module was
 * built for.
 */
const priceListCategorySchema = new Schema(
  {
    service: { type: String, enum: PRICELIST_SERVICES, required: true },
    name: { type: String, required: true, trim: true },
    sortOrder: { type: Number, required: true, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

priceListCategorySchema.index({ service: 1, name: 1 }, { unique: true });
priceListCategorySchema.index({ service: 1, sortOrder: 1 });

export type PriceListCategoryDoc = InferSchemaType<typeof priceListCategorySchema> & { _id: Types.ObjectId };

export const PriceListCategory = model('PriceListCategory', priceListCategorySchema);
