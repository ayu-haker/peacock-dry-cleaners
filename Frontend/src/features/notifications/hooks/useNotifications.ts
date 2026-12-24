import { useCallback, useEffect, useState } from 'react';
import * as notificationsApi from '../../../api/notifications';
import type { AppNotification } from '../../../api/notifications';

const POLL_INTERVAL_MS = 60_000;

export function useNotifications() {
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const result = await notificationsApi.listNotifications();
      setNotifications(result.notifications);
      setUnreadCount(result.unreadCount);
    } catch {
      // Silent — a failed poll shouldn't disrupt the page.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const handle = setInterval(() => void refresh(), POLL_INTERVAL_MS);
    return () => clearInterval(handle);
  }, [refresh]);

  const markAllRead = useCallback(async () => {
    if (unreadCount === 0) return;
    // Optimistic — reflect immediately, then persist.
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    await notificationsApi.markNotificationsRead();
  }, [unreadCount]);

  const markRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, read: true } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    await notificationsApi.markNotificationsRead([id]);
  }, []);

  return { notifications, unreadCount, loading, refresh, markAllRead, markRead };
}
