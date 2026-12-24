import { Card } from '../../../components/Card';
import { formatPaiseAsInr } from '../../../lib/money';
import type { DashboardConsolidated } from '../../../api/dashboard';

interface OverviewTilesProps {
  data: Pick<DashboardConsolidated, 'orders' | 'revenue' | 'today' | 'month'>;
}

function Tile({ label, value, accent }: { label: string; value: string; accent?: 'default' | 'alert' }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-xs text-ink/60 sm:text-sm">{label}</p>
      <p
        className={
          'mt-1 font-display text-xl font-medium sm:text-2xl ' +
          (accent === 'alert' ? 'text-rust' : 'text-pine')
        }
      >
        {value}
      </p>
    </Card>
  );
}

/**
 * The owner's at-a-glance strip: money first (today / this month / owed),
 * then the operational pipeline, with delays called out in the alert colour.
 */
export function OverviewTiles({ data }: OverviewTilesProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Revenue today" value={formatPaiseAsInr(data.today.revenue)} />
        <Tile label="Revenue this month" value={formatPaiseAsInr(data.month.revenue)} />
        <Tile label="Outstanding" value={formatPaiseAsInr(data.revenue.outstanding)} />
        <Tile label="Total orders" value={String(data.orders.total)} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Tile label="Processing" value={String(data.orders.processing)} />
        <Tile label="Pending pickup" value={String(data.orders.pendingPickup)} />
        <Tile label="Delivered" value={String(data.orders.delivered)} />
        <Tile
          label="Delayed (overdue)"
          value={String(data.orders.overdue)}
          accent={data.orders.overdue > 0 ? 'alert' : 'default'}
        />
      </div>
    </div>
  );
}
