import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * Persisted record of a queued/sent WhatsApp notification (AGENTS.md §8).
 * Sends go through a NotificationProvider interface (BullMQ job) — never
 * inline on the HTTP request that changes order status (GUARDRAIL #12).
 */
export const NOTIFICATION_TYPES = ['order_ready', 'order_delivered', 'wallet_low'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_STATUSES = ['queued', 'sent', 'delivered', 'failed'] as const;
export type NotificationStatus = (typeof NOTIFICATION_STATUSES)[number];

const notificationSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },
    /** Order that triggered it; null for non-order alerts like a low wallet. */
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', required: true },

    /** E.164, e.g. "+919812345678". */
    phone: { type: String, required: true, trim: true },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    templateName: { type: String, required: true, trim: true },

    status: { type: String, enum: NOTIFICATION_STATUSES, required: true, default: 'queued' },
    provider: { type: String, default: null },
    providerMessageId: { type: String, default: null },
    error: { type: String, default: null },

    queuedAt: { type: Date, required: true },
    sentAt: { type: Date, default: null },

    /** Idempotency guard so a retried job can't double-send. */
    idempotencyKey: { type: String, required: true },
  },
  { timestamps: true },
);

notificationSchema.index({ idempotencyKey: 1 }, { unique: true });
notificationSchema.index({ storeId: 1, status: 1, createdAt: -1 });

export type NotificationDoc = InferSchemaType<typeof notificationSchema> & { _id: Types.ObjectId };

export const Notification = model('Notification', notificationSchema);
