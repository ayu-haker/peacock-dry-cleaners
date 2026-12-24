import { Schema, model, type InferSchemaType, type Types } from 'mongoose';

/**
 * In-app notification shown in the bell menu. Distinct from the WhatsApp
 * `Notification` model in this folder (which is an outbound-message record):
 * this is a store-level activity feed — new order, order ready, delivered,
 * etc. Store-scoped so every staff member at a store sees the same feed;
 * super_admin (no store) sees all stores' notifications.
 */
export const APP_NOTIFICATION_TYPES = [
  'order_created',
  'order_sent_to_hq',
  'order_dispatched',
  'order_ready',
  'order_delivered',
  'order_cancelled',
  'order_delayed',
  'payment_received',
  'wallet_topup',
  'wallet_low',
] as const;
export type AppNotificationType = (typeof APP_NOTIFICATION_TYPES)[number];

const appNotificationSchema = new Schema(
  {
    storeId: { type: Schema.Types.ObjectId, ref: 'Store', required: true },

    type: { type: String, enum: APP_NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },

    /** Deep-link target — the bell item navigates to this order's receipt. */
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', default: null },

    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);

appNotificationSchema.index({ storeId: 1, read: 1, createdAt: -1 });
appNotificationSchema.index({ storeId: 1, createdAt: -1 });

export type AppNotificationDoc = InferSchemaType<typeof appNotificationSchema> & { _id: Types.ObjectId };

export const AppNotification = model('AppNotification', appNotificationSchema);
