import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * A package sale (kg-based, with validity). Sale and redemption are
 * separate transactions (AGENTS.md §6) — this document tracks the running
 * balance; PackageRedemption below is the append-only ledger. A redemption
 * may never exceed `remainingKg` or happen past `validTo` — enforced in the
 * service layer via an atomic conditional update, same pattern as order
 * status transitions.
 */
const packageSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },

    name: { type: String, required: true, trim: true },
    totalKg: { type: Number, required: true, min: 0 },
    remainingKg: { type: Number, required: true, min: 0 },

    purchaseAmount: { type: Number, required: true, min: 0 },
    validFrom: { type: Date, required: true },
    validTo: { type: Date, required: true },

    status: { type: String, enum: ['active', 'expired', 'exhausted'], required: true, default: 'active' },

    soldBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

packageSchema.index({ storeId: 1, customerId: 1, status: 1 });

export type PackageDoc = InferSchemaType<typeof packageSchema> & { _id: Types.ObjectId };

export const Package = model('Package', packageSchema);

const packageRedemptionSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
    packageId: { type: Schema.Types.ObjectId, ref: 'Package', required: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },

    kgRedeemed: { type: Number, required: true, min: 0 },
    redeemedAt: { type: Date, required: true },
    redeemedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

packageRedemptionSchema.index({ packageId: 1, createdAt: -1 });

export type PackageRedemptionDoc = InferSchemaType<typeof packageRedemptionSchema> & { _id: Types.ObjectId };

export const PackageRedemption = model('PackageRedemption', packageRedemptionSchema);
