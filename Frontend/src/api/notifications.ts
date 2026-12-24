import { api } from './axios';

export type AppNotificationType =
  | 'order_created'
  | 'order_sent_to_hq'
  | 'order_dispatched'
  | 'order_ready'
  | 'order_delivered'
  | 'order_cancelled'
  | 'order_delayed'
  | 'payment_received';

export interface AppNotification {
  _id: string;
  type: AppNotificationType;
  title: string;
  message: string;
  orderId: string | null;
  read: boolean;
  createdAt: string;
}

export interface ListNotificationsResult {
  notifications: AppNotification[];
  unreadCount: number;
}

export async function listNotifications(limit = 20): Promise<ListNotificationsResult> {
  const { data } = await api.get<{ success: boolean } & ListNotificationsResult>('/notifications', {
    params: { limit },
  });
  return { notifications: data.notifications, unreadCount: data.unreadCount };
}

/** Marks the given ids read, or all unread when ids is omitted. */
export async function markNotificationsRead(ids?: string[]): Promise<void> {
  await api.post('/notifications/mark-read', ids ? { ids } : {});
}
