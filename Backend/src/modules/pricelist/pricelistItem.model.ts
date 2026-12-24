import { Schema, model, type InferSchemaType, type Types } from 'mongoose';
import { type PriceListService } from './pricelistCategory.model';

/**
 * How an item is charged (AGENTS.md §6, hub-and-spoke pricing):
 *  - per_piece : qty × the chosen variant's price (dry cleaning, steam iron).
 *                Each physical garment still gets its own barcode tag.
 *  - per_kg    : total weight × ratePerKg (wash & fold / wash & iron / premium).
 *                The weight sets the money; the garments are listed separately
 *                for tracking and each still gets a barcode.
 */
export const PRICING_MODES = ['per_piece', 'per_kg'] as const;
export type PricingMode = (typeof PRICING_MODES)[number];

/**
 * Default SAC per service (AGENTS.md §6) — a starting value the add-item
 * form pre-fills, never a hardcoded rate used at billing time (GUARDRAIL
 * #5). Confirm exact SAC per service with the CA before go-live.
 */
export const DEFAULT_SAC_BY_SERVICE: Record<PriceListService, string> = {
  laundry: '999713',
  dry_cleaning: '999712',
  steam_iron: '999714',
};

/**
 * GST is OFF for everyone right now (small, mostly-unregistered shops) — so
 * items are created at 0% and bills show no tax. The field is kept so HQ can
 * raise a rate per item the day a franchise registers (the "keep the option"
 * decision), and billing already reads it per line.
 */
export const DEFAULT_GST_RATE = 0;

/**
 * A size/quality option of a per-piece item, e.g. Kurta → Small ₹129 /
 * Medium ₹149 / Large ₹189. A single-price item has exactly one variant
 * ("Standard"). Each variant carries its own _id so an order line can
 * snapshot exactly which one was chosen.
 */
const priceVariantSchema = new Schema(
  {
    label: { type: String, required: true, trim: true },
    /** Integer paise — never a float rupee amount (GUARDRAIL #2). */
    pricePaise: { type: Number, required: true, min: 0 },
  },
  { _id: true },
);
export type PriceVariant = InferSchemaType<typeof priceVariantSchema> & { _id: Types.ObjectId };

/**
 * A single item within a category, e.g. "Kurta" under Dry Cleaning > Men, or
 * "Wash & Fold" under Laundry. This is the master price list HQ controls and
 * every store displays (AGENTS.md §1) — franchises browse it read-only; only
 * super_admin may write here (GUARDRAIL #8, enforced in the service layer).
 *
 * Orders snapshot the chosen price / SAC / GST onto the order line at
 * creation (GUARDRAIL #3) — editing or deleting an item here never touches an
 * existing order or invoice.
 */
const priceListItemSchema = new Schema(
  {
    categoryId: { type: Schema.Types.ObjectId, ref: 'PriceListCategory', required: true },

    name: { type: String, required: true, trim: true },
    pricingMode: { type: String, enum: PRICING_MODES, required: true, default: 'per_piece' },

    /** per_piece only: one or more priced size/quality options. */
    variants: { type: [priceVariantSchema], default: [] },

    /**
     * per_piece only: how many physical garments one unit of this item is — a
     * "2 Pc Suit" is 2, a "3 Pc Suit" is 3. HQ sets it so the bill counts the
     * real pieces (not 1) and each piece gets its own barcode tag — otherwise a
     * multi-piece set is under-counted and a garment can go missing. Default 1.
     */
    pieceCount: { type: Number, default: 1, min: 1, max: 50 },
    /**
     * per_piece only: HQ's names for each piece of a set (e.g. a 3-piece lehenga
     * → ["Choli","Lehanga","Dupatta"]), aligned to pieceCount. Each physical
     * piece's tag carries its name, and the bill lists them in small text.
     * Blank/empty = unnamed pieces (the old numeric-only behaviour).
     */
    pieceLabels: { type: [String], default: [] },

    /** per_kg only: price for one kilogram, integer paise. */
    ratePerKg: { type: Number, default: null, min: 0 },
    /** per_kg only: minimum billable weight (e.g. 3 kg). Advisory — the UI warns, never blocks. */
    minKg: { type: Number, default: null, min: 0 },

    sacCode: { type: String, required: true, trim: true },
    /** Percent, e.g. 18. 0 while GST is off (the default now). */
    gstRate: { type: Number, required: true, min: 0, max: 100, default: DEFAULT_GST_RATE },

    isActive: { type: Boolean, default: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

// Enforce the per-mode invariant at the data layer so a malformed item can
// never reach billing. Throwing (rather than calling next with an error) is
// the pattern this codebase settled on for pre-validate hooks.
priceListItemSchema.pre('validate', function enforcePricingShape() {
  const doc = this as unknown as PriceListItemDoc;
  if (doc.pricingMode === 'per_piece') {
    if (!doc.variants || doc.variants.length === 0) {
      throw new Error('A per-piece item needs at least one price variant');
    }
  } else if (doc.ratePerKg == null) {
    throw new Error('A per-kg item needs a ratePerKg');
  }
});

priceListItemSchema.index({ categoryId: 1, name: 1 }, { unique: true });
priceListItemSchema.index({ categoryId: 1, isActive: 1 });

export type PriceListItemDoc = InferSchemaType<typeof priceListItemSchema> & { _id: Types.ObjectId };

export const PriceListItem = model('PriceListItem', priceListItemSchema);
