import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

export const CUSTOMER_SOURCES = ['walk_in', 'social_media', 'referred'] as const;
export type CustomerSource = (typeof CUSTOMER_SOURCES)[number];

export const CUSTOMER_STATUSES = ['active', 'inactive'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

const customerSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },

    /** Unique per store, e.g. "NL02-C00007" — never reused, never renumbered. */
    customerCode: { type: String, required: true, trim: true, uppercase: true },

    name: { type: String, required: true, trim: true },
    /** National number, digits only (e.g. "9876543210"). Country code is `dialCode`. */
    phone: { type: String, required: true, trim: true },
    /** E.164 country calling code, e.g. "+91". Drives the WhatsApp link. Defaults to India. */
    dialCode: { type: String, trim: true, default: '+91' },
    email: { type: String, trim: true, lowercase: true, default: null },

    address: { type: String, trim: true, default: null },
    city: { type: String, trim: true, default: null },
    state: { type: String, trim: true, default: null },
    pincode: { type: String, trim: true, default: null },
    location: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      accuracy: { type: Number, default: null },
      capturedAt: { type: Date, default: null },
    },

    /** Customer's own GSTIN, for B2B billing — optional. */
    gstNo: { type: String, trim: true, uppercase: true, default: null },

    /** Standing discount % that pre-fills at billing (e.g. a regular who always gets 10%). Still capped by the store. */
    defaultDiscountPct: { type: Number, default: 0, min: 0, max: 100 },

    /**
     * Prepaid wallet balance in paise. The customer tops up; orders can be paid
     * from it; a low balance triggers a WhatsApp alert. Mutated only via atomic
     * $inc guarded so it can never go negative; every change is a WalletTxn.
     */
    walletBalance: { type: Number, default: 0, min: 0 },

    source: { type: String, enum: CUSTOMER_SOURCES, required: true, default: 'walk_in' },
    /** Only meaningful when source === 'referred'. */
    referredBy: { type: String, trim: true, default: null },

    status: { type: String, enum: CUSTOMER_STATUSES, required: true, default: 'active' },

    notes: { type: String, trim: true, default: null },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

// AGENTS.md §11 performance: {storeId,phone} unique.
customerSchema.index({ storeId: 1, phone: 1 }, { unique: true });
customerSchema.index({ storeId: 1, customerCode: 1 }, { unique: true });
customerSchema.index({ storeId: 1, status: 1, createdAt: -1 });
customerSchema.index({ storeId: 1, name: 1 });

export type CustomerDoc = InferSchemaType<typeof customerSchema> & { _id: Types.ObjectId };

export const Customer = model('Customer', customerSchema);
