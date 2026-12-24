import { Navigate } from 'react-router-dom';
import { StoreReportCards } from '../features/reports/components/StoreReportCards';
import { useOverview } from '../features/dashboard/hooks/useOverview';
import { useAuth } from '../hooks/useAuth';

/**
 * Level 1 of the report drill-down. HQ picks a store; a store user has only
 * one store, so they skip straight to it.
 */
export default function ReportsPage() {
  const { user } = useAuth();
  const { overview, loading } = useOverview();
  const isHq = user?.role === 'super_admin';

  if (loading || !overview) {
    return <p className="py-10 text-center text-sm text-ink/50">Loading…</p>;
  }

  if (!isHq) {
    const ownStore = overview.stores[0];
    return ownStore ? (
      <Navigate to={`/reports/stores/${ownStore.storeId}`} replace />
    ) : (
      <p className="py-10 text-center text-sm text-ink/50">No store data yet.</p>
    );
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl">Reports</h1>
      <p className="mb-6 text-sm text-ink/60">Pick a store to see its customers and orders.</p>
      <StoreReportCards stores={overview.stores} />
    </div>
  );
}
