import { Types } from 'mongoose';
import { AppNotification, type AppNotificationDoc, type AppNotificationType } from './appNotification.model';

export interface CreateAppNotificationInput {
  storeId: Types.ObjectId | string;
  type: AppNotificationType;
  title: string;
  message: string;
  orderId?: Types.ObjectId | string | null;
}

/**
 * Best-effort: writes an activity-feed entry. Callers that create these as a
 * side effect (e.g. order creation) should not let a notification failure
 * break the primary operation, so this swallows/logs its own errors.
 */
export async function createAppNotification(input: CreateAppNotificationInput): Promise<void> {
  try {
    await AppNotification.create({
      storeId: input.storeId,
      type: input.type,
      title: input.title,
      message: input.message,
      orderId: input.orderId ?? null,
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[appNotification] failed to create:', err);
  }
}

export interface ListNotificationsResult {
  notifications: AppNotificationDoc[];
  unreadCount: number;
}

export async function listNotifications(
  storeFilter: Record<string, unknown>,
  limit = 20,
): Promise<ListNotificationsResult> {
  const [notifications, unreadCount] = await Promise.all([
    AppNotification.find(storeFilter).sort({ createdAt: -1 }).limit(Math.min(limit, 50)),
    AppNotification.countDocuments({ ...storeFilter, read: false }),
  ]);
  return { notifications, unreadCount };
}

/** Marks the given ids read, or every unread notification in scope when ids is omitted. */
export async function markRead(storeFilter: Record<string, unknown>, ids?: string[]): Promise<void> {
  const filter: Record<string, unknown> = { ...storeFilter, read: false };
  if (ids && ids.length > 0) {
    filter._id = { $in: ids.map((id) => new Types.ObjectId(id)) };
  }
  await AppNotification.updateMany(filter, { $set: { read: true } });
}
