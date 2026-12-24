import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

export const PAYMENT_METHODS = ['cash', 'upi', 'wallet'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_TXN_TYPES = ['payment', 'advance', 'refund'] as const;
export type PaymentTxnType = (typeof PAYMENT_TXN_TYPES)[number];

/**
 * One record per collection event. Order.paymentStatus/amountPaid are
 * derived from these — recomputed by the service layer, not hand-edited.
 * `provider`/`providerRef` are unused today (cash/UPI only) but let a
 * PaymentProvider interface add Razorpay later without touching billing
 * core (AGENTS.md §6).
 */
const paymentSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },

    type: { type: String, enum: PAYMENT_TXN_TYPES, required: true, default: 'payment' },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    amount: { type: Number, required: true, min: 1 },

    provider: { type: String, default: null },
    providerRef: { type: String, default: null },

    collectedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    collectedAt: { type: Date, required: true },
    notes: { type: String, trim: true, default: null },
  },
  { timestamps: true },
);

paymentSchema.index({ storeId: 1, orderId: 1, createdAt: -1 });

export type PaymentDoc = InferSchemaType<typeof paymentSchema> & { _id: Types.ObjectId };

export const Payment = model('Payment', paymentSchema);
