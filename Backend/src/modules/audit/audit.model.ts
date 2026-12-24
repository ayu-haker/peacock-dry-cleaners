import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * Audit trail for the sensitive actions called out in AGENTS.md §11: price
 * edits, money movement, invoice issue, refunds, tag reprints, subscription
 * changes. Written by the service layer alongside the mutating write, never
 * reconstructed after the fact.
 */
export const AUDIT_ACTIONS = [
  'pricelist_price_edit',
  'payment_collected',
  'roundoff_waived',
  'refund_issued',
  'invoice_issued',
  'invoice_cancelled',
  'label_reprinted',
  'garment_flagged',
  'status_corrected',
  'order_edited',
  'subscription_revoked',
  'subscription_reactivated',
  'password_reset',
  'password_changed',
  'profile_updated',
  'user_created',
  'user_updated',
  'expense_created',
  'expense_updated',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

const auditLogSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', default: null },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },

    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: Schema.Types.ObjectId, required: true },

    before: { type: Schema.Types.Mixed, default: null },
    after: { type: Schema.Types.Mixed, default: null },

    at: { type: Date, required: true, default: () => new Date() },
  },
  { versionKey: false },
);

auditLogSchema.index({ entityType: 1, entityId: 1, at: -1 });
auditLogSchema.index({ storeId: 1, at: -1 });

export type AuditLogDoc = InferSchemaType<typeof auditLogSchema> & { _id: Types.ObjectId };

export const AuditLog = model('AuditLog', auditLogSchema);
