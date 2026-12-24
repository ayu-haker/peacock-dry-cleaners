import { ORDER_STATUS_LABELS, type OrderStatus } from '../../../lib/constants';

/**
 * A distinct colour per lifecycle stage so a status is readable at a glance in
 * a dense list. Cancelled keeps the brand rust; the rest use muted functional
 * tints (not brand colours — these are status affordances, like a traffic light).
 */
const STATUS_STYLES: Record<OrderStatus, string> = {
  BOOKED: 'bg-slate-100 text-slate-700 ring-slate-200',
  SENT_TO_HQ: 'bg-indigo-100 text-indigo-700 ring-indigo-200',
  RECEIVED_AT_HQ: 'bg-sky-100 text-sky-700 ring-sky-200',
  IN_PROCESS: 'bg-amber-100 text-amber-800 ring-amber-200',
  QC: 'bg-violet-100 text-violet-700 ring-violet-200',
  DISPATCHED_TO_STORE: 'bg-cyan-100 text-cyan-800 ring-cyan-200',
  READY_AT_STORE: 'bg-green-100 text-green-800 ring-green-200',
  DELIVERED: 'bg-emerald-600 text-white ring-emerald-700',
  CLOSED: 'bg-ink/10 text-ink/60 ring-ink/15',
  ON_HOLD: 'bg-orange-100 text-orange-800 ring-orange-200',
  CANCELLED: 'bg-rust text-cream ring-rust',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ring-1 ${STATUS_STYLES[status]}`}
    >
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}
