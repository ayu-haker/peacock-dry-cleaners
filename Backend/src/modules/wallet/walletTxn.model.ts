import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * Append-only ledger of prepaid-wallet movements for a customer. The
 * customer's walletBalance is the running total; every change writes one of
 * these so a balance can always be reconstructed and audited.
 *   topup  — customer paid money into the wallet (cash/upi)
 *   debit  — an order was paid from the wallet
 *   refund — money returned from the wallet
 *   adjust — manual correction by HQ
 */
export const WALLET_TXN_TYPES = ['topup', 'debit', 'refund', 'adjust'] as const;
export type WalletTxnType = (typeof WALLET_TXN_TYPES)[number];

const walletTxnSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },

    type: { type: String, enum: WALLET_TXN_TYPES, required: true },
    /** Always a positive integer paise; `type` says whether it added or removed. */
    amount: { type: Number, required: true, min: 1 },
    /** Wallet balance (paise) immediately after this movement. */
    balanceAfter: { type: Number, required: true, min: 0 },

    /** Set for `debit` — which order consumed the credit. */
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    /** Set for `topup` — how the money came in. */
    method: { type: String, enum: ['cash', 'upi'], default: null },
    note: { type: String, trim: true, default: null },

    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

walletTxnSchema.index({ customerId: 1, createdAt: -1 });
walletTxnSchema.index({ storeId: 1, createdAt: -1 });

export type WalletTxnDoc = InferSchemaType<typeof walletTxnSchema> & { _id: Types.ObjectId };

export const WalletTxn = model('WalletTxn', walletTxnSchema);
