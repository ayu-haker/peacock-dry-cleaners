import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { formatIstDateTime } from '../../../lib/datetime';
import type { AppNotification } from '../../../api/notifications';
import { useNotifications } from '../hooks/useNotifications';

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="h-6 w-6">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 17h5l-1.4-1.4a2 2 0 0 1-.6-1.4V11a6 6 0 1 0-12 0v3.2a2 2 0 0 1-.6 1.4L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9"
      />
    </svg>
  );
}

export function NotificationBell() {
  const navigate = useNavigate();
  const { notifications, unreadCount, loading, refresh, markAllRead, markRead } = useNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  function toggleOpen() {
    setOpen((v) => {
      const next = !v;
      if (next) void refresh(); // pull the latest the moment the panel opens
      return next;
    });
  }

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  function handleItemClick(n: AppNotification) {
    if (!n.read) void markRead(n._id);
    setOpen(false);
    if (n.orderId) navigate(`/orders/${n.orderId}/receipt`);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={toggleOpen}
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
        className="relative rounded p-1.5 text-cream hover:bg-cream/10"
      >
        <BellIcon />
        {unreadCount > 0 ? (
          <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rust px-1 text-[10px] font-medium leading-none text-cream">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-lg bg-cream text-ink shadow-lg ring-1 ring-ink/15">
          <div className="flex items-center justify-between border-b border-ink/10 px-4 py-2.5">
            <span className="font-medium">Notifications</span>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void markAllRead()}
                className="text-xs font-medium text-pine hover:underline"
              >
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <p className="px-4 py-8 text-center text-sm text-ink/50">Loading…</p>
            ) : notifications.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink/50">No notifications yet.</p>
            ) : (
              notifications.map((n) => (
                <button
                  key={n._id}
                  type="button"
                  onClick={() => handleItemClick(n)}
                  className={
                    'flex w-full flex-col items-start gap-0.5 border-b border-ink/5 px-4 py-2.5 text-left hover:bg-ink/5 ' +
                    (n.read ? '' : 'bg-marigold/10')
                  }
                >
                  <span className="flex w-full items-center gap-2">
                    {!n.read ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-marigold" /> : null}
                    <span className="text-sm font-medium text-ink">{n.title}</span>
                  </span>
                  <span className="text-sm text-ink/70">{n.message}</span>
                  <span className="text-xs text-ink/40">{formatIstDateTime(n.createdAt)}</span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
