import { Badge } from '../../../components/Badge';
import { formatMinutes } from '../../../lib/duration';
import { formatPaiseAsInr } from '../../../lib/money';
import type { DashboardStoreRow } from '../../../api/dashboard';

interface StoreOverviewTableProps {
  stores: DashboardStoreRow[];
}

export function StoreOverviewTable({ stores }: StoreOverviewTableProps) {
  if (stores.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No stores yet.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
      <table className="w-full min-w-[880px] border-collapse text-left text-sm">
        <thead>
          <tr className="bg-pine text-cream">
            <th className="px-3 py-2.5 font-medium">Store</th>
            <th className="px-3 py-2.5 text-right font-medium">Month revenue</th>
            <th className="px-3 py-2.5 text-right font-medium">Outstanding</th>
            <th className="px-3 py-2.5 text-right font-medium">Orders</th>
            <th className="px-3 py-2.5 text-right font-medium">Processing</th>
            <th className="px-3 py-2.5 text-right font-medium">Pending</th>
            <th className="px-3 py-2.5 text-right font-medium">Delivered</th>
            <th className="px-3 py-2.5 text-right font-medium">Delayed</th>
            <th className="px-3 py-2.5 text-right font-medium">Turnaround</th>
          </tr>
        </thead>
        <tbody>
          {stores.map((s) => (
            <tr key={s.storeId} className="border-t border-ink/10 bg-cream">
              <td className="px-3 py-2.5 whitespace-nowrap">
                <span className="font-medium text-ink">{s.storeName}</span>{' '}
                <span className="text-ink/50">· {s.storeCode}</span>
                {!s.isActive ? (
                  <span className="ml-2">
                    <Badge tone="error">Off</Badge>
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(s.month.revenue)}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(s.revenue.outstanding)}</td>
              <td className="px-3 py-2.5 text-right font-medium text-ink">{s.orders.total}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{s.orders.processing}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{s.orders.pendingPickup}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{s.orders.delivered}</td>
              <td className={'px-3 py-2.5 text-right font-medium ' + (s.orders.overdue > 0 ? 'text-rust' : 'text-ink/40')}>
                {s.orders.overdue}
              </td>
              <td className="px-3 py-2.5 text-right text-ink/70">{formatMinutes(s.avgTurnaroundMinutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
