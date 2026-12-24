import { Link } from 'react-router-dom';
import { Badge } from '../../../components/Badge';
import { formatMinutes } from '../../../lib/duration';
import { formatPaiseAsInr } from '../../../lib/money';
import type { DashboardStoreRow } from '../../../api/dashboard';

interface StoreReportCardsProps {
  stores: DashboardStoreRow[];
}

function Stat({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div>
      <p className="text-xs text-ink/55">{label}</p>
      <p className={'mt-0.5 text-sm font-medium ' + (alert ? 'text-rust' : 'text-ink')}>{value}</p>
    </div>
  );
}

/** Level 1 of the report drill-down: pick a store. One card per store, with its headline numbers. */
export function StoreReportCards({ stores }: StoreReportCardsProps) {
  if (stores.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No stores yet.</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {stores.map((store) => (
        <Link
          key={store.storeId}
          to={`/reports/stores/${store.storeId}`}
          className="block rounded-lg bg-cream p-5 shadow-sm ring-1 ring-ink/10 transition-colors hover:ring-pine"
        >
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="font-display text-lg font-medium text-pine">{store.storeName}</p>
              <p className="text-sm text-ink/55">Store ID: {store.storeCode}</p>
            </div>
            <div className="flex items-center gap-2">
              {!store.isActive ? <Badge tone="error">Deactivated</Badge> : null}
              <span className="text-sm font-medium text-pine">View report →</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            <Stat label="Orders" value={String(store.orders.total)} />
            <Stat label="Month revenue" value={formatPaiseAsInr(store.month.revenue)} />
            <Stat label="Outstanding" value={formatPaiseAsInr(store.revenue.outstanding)} />
            <Stat label="Turnaround" value={formatMinutes(store.avgTurnaroundMinutes)} />
            <Stat label="Processing" value={String(store.orders.processing)} />
            <Stat label="Pending pickup" value={String(store.orders.pendingPickup)} />
            <Stat label="Delivered" value={String(store.orders.delivered)} />
            <Stat label="Delayed" value={String(store.orders.overdue)} alert={store.orders.overdue > 0} />
          </div>
        </Link>
      ))}
    </div>
  );
}
