import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

const invoiceLineSchema = new Schema(
  {
    description: { type: String, required: true, trim: true },
    sacCode: { type: String, required: true, trim: true },
    taxableValue: { type: Number, required: true, min: 0 },
    cgst: { type: Number, required: true, default: 0 },
    sgst: { type: Number, required: true, default: 0 },
    igst: { type: Number, required: true, default: 0 },
    total: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

/**
 * Invoice number is gapless per GSTIN per FY and immutable once issued
 * (GUARDRAIL #4). Corrections are a credit note or a new invoice — never an
 * edit to `lines`/totals on an issued document. Enforce immutability in the
 * service layer (reject any update once status === 'issued').
 */
const invoiceSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true },

    /** Snapshot from the store at issue time — never dereferenced live after issue. */
    gstin: { type: String, required: true, trim: true, uppercase: true },
    fyLabel: { type: String, required: true },
    seq: { type: Number, required: true },
    /** e.g. "27ABCDE1234F1Z5/25-26/000042" */
    invoiceNumber: { type: String, required: true, trim: true },

    lines: { type: [invoiceLineSchema], default: [] },

    taxableValue: { type: Number, required: true },
    cgst: { type: Number, required: true, default: 0 },
    sgst: { type: Number, required: true, default: 0 },
    igst: { type: Number, required: true, default: 0 },
    roundOff: { type: Number, required: true, default: 0 },
    totalAmount: { type: Number, required: true },

    status: { type: String, enum: ['issued', 'cancelled'], required: true, default: 'issued' },
    /** Set only on a credit note document, pointing back at the invoice it corrects. */
    creditNoteOf: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },

    issuedAt: { type: Date, required: true },
    issuedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

invoiceSchema.index({ gstin: 1, fyLabel: 1, invoiceNumber: 1 }, { unique: true });
invoiceSchema.index({ storeId: 1, createdAt: -1 });
invoiceSchema.index({ orderId: 1 });

export type InvoiceDoc = InferSchemaType<typeof invoiceSchema> & { _id: Types.ObjectId };

export const Invoice = model('Invoice', invoiceSchema);
