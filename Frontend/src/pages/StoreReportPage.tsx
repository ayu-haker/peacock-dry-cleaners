import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card } from '../components/Card';
import { Pagination } from '../components/Pagination';
import { CustomerReportTable } from '../features/reports/components/CustomerReportTable';
import { useCustomerReport } from '../features/reports/hooks/useCustomerReport';
import { useOverview } from '../features/dashboard/hooks/useOverview';
import { useAuth } from '../hooks/useAuth';
import { formatMinutes } from '../lib/duration';
import { formatPaiseAsInr } from '../lib/money';

function Stat({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-ink/60">{label}</p>
      <p className={'mt-1 font-display text-xl font-medium ' + (alert ? 'text-rust' : 'text-pine')}>{value}</p>
    </Card>
  );
}

/** Level 2: everything for one store — its headline numbers, then its customers. */
export default function StoreReportPage() {
  const { storeId } = useParams<{ storeId: string }>();
  const { user } = useAuth();
  const isHq = user?.role === 'super_admin';
  const [search, setSearch] = useState('');

  const { overview } = useOverview();
  const { rows, totals, total, page, setPage, limit, loading } = useCustomerReport(storeId, search);

  const store = overview?.stores.find((s) => s.storeId === storeId);

  return (
    <div>
      {isHq ? (
        <Link to="/reports" className="mb-3 inline-block text-sm font-medium text-ink/60 hover:text-ink">
          ← All stores
        </Link>
      ) : null}

      <h1 className="mb-1 text-2xl">{store ? store.storeName : 'Store report'}</h1>
      <p className="mb-6 text-sm text-ink/60">
        {store ? `Store ID: ${store.storeCode}` : ''}
        {store?.avgTurnaroundMinutes !== undefined
          ? ` · avg turnaround ${formatMinutes(store?.avgTurnaroundMinutes ?? null)}`
          : ''}
      </p>

      {store ? (
        <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <Stat label="Total orders" value={String(store.orders.total)} />
          <Stat label="Month revenue" value={formatPaiseAsInr(store.month.revenue)} />
          <Stat label="Outstanding" value={formatPaiseAsInr(store.revenue.outstanding)} />
          <Stat label="Delayed" value={String(store.orders.overdue)} alert={store.orders.overdue > 0} />
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-medium text-ink">Customers</h2>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, ID, or phone"
          className="w-full max-w-xs rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
      ) : (
        <>
          <CustomerReportTable
            rows={rows}
            totals={totals}
            linkTo={(customerId) => `/reports/stores/${storeId}/customers/${customerId}`}
          />
          <Pagination page={page} limit={limit} total={total} onPageChange={setPage} noun="customers" />
        </>
      )}
    </div>
  );
}
