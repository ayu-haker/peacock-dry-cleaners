import { OverviewTiles } from '../features/dashboard/components/OverviewTiles';
import { StoreOverviewTable } from '../features/dashboard/components/StoreOverviewTable';
import { DeliveryPlan } from '../features/orders/components/DeliveryPlan';
import { useOverview } from '../features/dashboard/hooks/useOverview';
import { useAuth } from '../hooks/useAuth';
import { can } from '../lib/permissions';
import { formatMinutes } from '../lib/duration';

export default function DashboardPage() {
  const { user } = useAuth();
  const { overview, loading } = useOverview();
  const isHq = user?.role === 'super_admin';
  const showMoney = can(user, 'view_money');

  const storeRow = overview?.stores[0];

  return (
    <div>
      {loading || !overview ? (
        <p className="text-sm text-ink/50">Loading…</p>
      ) : isHq ? (
        <>
          <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-medium text-ink">All stores</h2>
            <p className="text-sm text-ink/60">
              {overview.consolidated.activeStoreCount} of {overview.consolidated.storeCount} active · avg
              turnaround {formatMinutes(overview.consolidated.avgTurnaroundMinutes)}
            </p>
          </div>
          {showMoney ? <OverviewTiles data={overview.consolidated} /> : null}

          <div className="mt-8">
            <DeliveryPlan stores={overview.stores} />
          </div>

          {showMoney ? (
            <>
              <h2 className="mb-3 mt-8 font-display text-lg font-medium text-ink">By store</h2>
              <StoreOverviewTable stores={overview.stores} />
            </>
          ) : null}
        </>
      ) : storeRow ? (
        <>
          {showMoney ? <OverviewTiles data={storeRow} /> : null}
          <p className="mt-3 text-sm text-ink/60">
            Avg turnaround (drop-off → ready): {formatMinutes(storeRow.avgTurnaroundMinutes)}
          </p>

          <div className="mt-8">
            <DeliveryPlan />
          </div>
        </>
      ) : (
        <p className="text-sm text-ink/50">No data for your store yet.</p>
      )}
    </div>
  );
}
