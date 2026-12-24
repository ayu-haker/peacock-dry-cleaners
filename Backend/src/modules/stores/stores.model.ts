import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

const addressSchema = new Schema(
  {
    line1: { type: String, required: true, trim: true },
    line2: { type: String, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    pincode: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const storeSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    /** Short code used in order refs, e.g. "NL01". */
    code: { type: String, required: true, trim: true, uppercase: true },

    /**
     * GSTIN lives on the store — invoices read it from here (AGENTS.md §3).
     * Optional: a new franchise may not be GST-registered yet. Null (never "")
     * so the invoice counter key `invoice:{gstin}:{FY}` can't be built from a
     * blank, and so a store without one is easy to query.
     */
    gstin: { type: String, default: null, trim: true, uppercase: true },

    address: { type: addressSchema, required: true },
    /** National number, digits only. Country code is `dialCode`. */
    phone: { type: String, required: true, trim: true },
    /** E.164 country calling code, e.g. "+91". Defaults to India. */
    dialCode: { type: String, trim: true, default: '+91' },

    /**
     * Largest discount (percent of the pre-GST subtotal) this store's counter
     * may give on an order without HQ approval. HQ sets it per store
     * (bargaining is offline); the order service rejects anything above it.
     */
    maxDiscountPct: { type: Number, default: 20, min: 0, max: 100 },

    /**
     * Master GST switch for this store. OFF by default (small shops aren't
     * registered). When off, orders are billed with no tax regardless of item
     * GST rates; when on, each line's gstRate applies. The effective rate is
     * snapshotted onto the order at creation, so flipping this never changes a
     * past bill (GUARDRAIL #3).
     */
    gstEnabled: { type: Boolean, default: false },

    // Admin-managed UPI payment settings
    upiId: { type: String, trim: true, default: 'namastelondonts4@okaxis' },
    upiPayeeName: { type: String, trim: true, default: 'Peacock Dry Cleaners' },
    helplinePhone: { type: String, trim: true, default: '7234081371' },

    /**
     * The HQ / central plant (where washing happens). Protected everywhere:
     * it can never be deactivated or deleted — losing it would break the whole
     * operation. Exactly one store should carry this flag.
     */
    isHeadquarters: { type: Boolean, default: false },

    isActive: { type: Boolean, default: true },
    subscription: {
      status: { type: String, enum: ['active', 'revoked'], default: 'active' },
      revokedAt: { type: Date, default: null },
      revokedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    },
  },
  { timestamps: true },
);

storeSchema.index({ code: 1 }, { unique: true });

/**
 * Reserved code for the HQ / central plant. A store is treated as HQ if it
 * carries the isHeadquarters flag OR uses this code — so an existing plant is
 * protected even before the flag has been set on it.
 */
export const HQ_STORE_CODE = 'NL01';
export function isHqStore(store: { isHeadquarters?: boolean | null; code?: string | null }): boolean {
  return store.isHeadquarters === true || store.code === HQ_STORE_CODE;
}

// --- Safety net at the model layer (defence in depth) ---------------------
// These fire however the write is attempted, catching any code path the
// service guards might miss.

/** An HQ store can never be saved in a deactivated state. */
storeSchema.pre('save', async function blockHqDeactivation() {
  const doc = this as unknown as StoreDoc;
  if (isHqStore(doc) && doc.isActive === false) {
    throw new Error('The HQ / plant store cannot be deactivated.');
  }
});

/** An HQ store can never be deleted (query-style deletes). */
async function blockHqDelete(this: { model: typeof Store; getFilter: () => Record<string, unknown> }) {
  const target = await this.model.findOne(this.getFilter()).select('isHeadquarters code');
  if (target && isHqStore(target)) {
    throw new Error('The HQ / plant store cannot be deleted.');
  }
}
storeSchema.pre('deleteOne', { document: false, query: true }, blockHqDelete);
storeSchema.pre('findOneAndDelete', { document: false, query: true }, blockHqDelete);

export type StoreDoc = InferSchemaType<typeof storeSchema> & { _id: Types.ObjectId };

export const Store = model('Store', storeSchema);
