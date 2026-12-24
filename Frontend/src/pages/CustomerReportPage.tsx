import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Card } from '../components/Card';
import { Pagination } from '../components/Pagination';
import { OrderReportTable } from '../features/orders/components/OrderReportTable';
import { useOrderReport } from '../features/orders/hooks/useOrderReport';
import * as customersApi from '../api/customers';
import { CUSTOMER_SOURCE_LABELS, type Customer } from '../api/customers';
import { formatPaiseAsInr } from '../lib/money';

/**
 * Level 3: one customer's full order detail — order no., due date, status,
 * pieces, gross/paid/balance per order, with totals.
 */
export default function CustomerReportPage() {
  const { storeId, customerId } = useParams<{ storeId: string; customerId: string }>();
  const [customer, setCustomer] = useState<Customer | null>(null);

  useEffect(() => {
    if (!customerId) return;
    void customersApi.getCustomer(customerId).then(setCustomer).catch(() => setCustomer(null));
  }, [customerId]);

  const fixedParams = useMemo(() => (customerId ? { customerId } : {}), [customerId]);
  const { rows, totals, total, page, setPage, limit, loading, refresh, patchRows } = useOrderReport(fixedParams);

  return (
    <div>
      <Link
        to={`/reports/stores/${storeId}`}
        className="mb-3 inline-block text-sm font-medium text-ink/60 hover:text-ink"
      >
        ← Store report
      </Link>

      <h1 className="mb-1 text-2xl">{customer?.name ?? 'Customer'}</h1>
      <p className="mb-6 text-sm text-ink/60">
        {customer ? `${customer.customerCode} · ${customer.phone}` : ''}
      </p>

      {customer ? (
        <Card className="mb-6">
          <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <p>
              <span className="text-ink/60">Email:</span> {customer.email ?? '—'}
            </p>
            <p>
              <span className="text-ink/60">Address:</span>{' '}
              {[customer.address, customer.city, customer.state, customer.pincode].filter(Boolean).join(', ') ||
                '—'}
            </p>
            <p>
              <span className="text-ink/60">Source:</span> {CUSTOMER_SOURCE_LABELS[customer.source]}
            </p>
            <p>
              <span className="text-ink/60">Total orders:</span> {total}
            </p>
            <p>
              <span className="text-ink/60">Total pieces:</span> {totals.pieces}
            </p>
            <p>
              <span className="text-ink/60">Balance due:</span>{' '}
              <span className={totals.balance > 0 ? 'font-medium text-rust' : 'text-ink'}>
                {formatPaiseAsInr(totals.balance)}
              </span>
            </p>
          </div>
        </Card>
      ) : null}

      <h2 className="mb-3 font-display text-lg font-medium text-ink">Orders</h2>
      {loading ? (
        <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
      ) : (
        <>
          <OrderReportTable
            rows={rows}
            totals={totals}
            showCustomer={false}
            onStatusChanged={(ids, status) => {
              patchRows(ids, { status });
              void refresh({ silent: true });
            }}
          />
          <Pagination page={page} limit={limit} total={total} onPageChange={setPage} noun="orders" />
        </>
      )}
    </div>
  );
}
