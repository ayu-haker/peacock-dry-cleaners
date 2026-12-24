import { Types } from 'mongoose';
import { env } from '../../config/env';
import { Notification, type NotificationType } from './notifications.model';

export interface QueueWhatsAppInput {
  storeId: Types.ObjectId;
  customerId: Types.ObjectId;
  orderId?: Types.ObjectId | null;
  /** E.164, e.g. "+919812345678". */
  phone: string;
  type: NotificationType;
  templateName: string;
  /** Unique per logical event so a retry can't double-send. */
  idempotencyKey: string;
}

/**
 * Records an outbound WhatsApp message as a queued Notification. Actual sending
 * is a NotificationProvider's job (BullMQ worker) once a Business API account
 * is configured (AGENTS.md §8, GUARDRAIL #12) — until then it stays 'queued'
 * and we log the intent. Best-effort: never throws into the caller's flow.
 */
export async function queueWhatsApp(input: QueueWhatsAppInput): Promise<void> {
  try {
    await Notification.updateOne(
      { idempotencyKey: input.idempotencyKey },
      {
        $setOnInsert: {
          storeId: input.storeId,
          customerId: input.customerId,
          orderId: input.orderId ?? null,
          phone: input.phone,
          type: input.type,
          templateName: input.templateName,
          status: 'queued',
          queuedAt: new Date(),
          idempotencyKey: input.idempotencyKey,
        },
      },
      { upsert: true },
    );
    if (!env.whatsapp.provider) {
      // eslint-disable-next-line no-console
      console.log(`[whatsapp] queued ${input.type} to ${input.phone} (no provider configured — will send once wired)`);
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[whatsapp] failed to queue notification:', err);
  }
}
