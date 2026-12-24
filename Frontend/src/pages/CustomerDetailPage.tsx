import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Badge } from '../components/Badge';
import { Card } from '../components/Card';
import { OrderReportTable } from '../features/orders/components/OrderReportTable';
import { useOrderReport } from '../features/orders/hooks/useOrderReport';
import { WalletCard } from '../features/customers/components/WalletCard';
import * as customersApi from '../api/customers';
import { CUSTOMER_SOURCE_LABELS, type Customer } from '../api/customers';

export default function CustomerDetailPage() {
  const { customerId } = useParams<{ customerId: string }>();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState<Customer | null>(null);

  useEffect(() => {
    if (!customerId) return;
    void customersApi.getCustomer(customerId).then(setCustomer);
  }, [customerId]);

  const { rows, totals, loading, refresh, patchRows } = useOrderReport(customerId ? { customerId } : {});

  if (!customerId) {
    return <p className="py-10 text-center text-sm text-ink/50">No customer selected.</p>;
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl">{customer?.name ?? 'Loading…'}</h1>
          {customer ? <p className="text-sm text-ink/60">{customer.customerCode}</p> : null}
        </div>
        <button type="button" className="btn-cta" onClick={() => navigate(`/orders/new/${customerId}`)}>
          + New order
        </button>
      </div>

      {customer ? (
        <Card className="mb-6">
          <div className="grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <p>
              <span className="text-ink/60">Phone:</span> {customer.phone}
            </p>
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
              {customer.referredBy ? ` (${customer.referredBy})` : ''}
            </p>
            <p>
              <span className="text-ink/60">GST No.:</span> {customer.gstNo ?? '—'}
            </p>
            <p>
              <span className="text-ink/60">Status:</span>{' '}
              <Badge tone={customer.status === 'active' ? 'pine' : 'error'}>
                {customer.status === 'active' ? 'Active' : 'Inactive'}
              </Badge>
            </p>
          </div>
        </Card>
      ) : null}

      {customerId ? <WalletCard customerId={customerId} /> : null}

      <h2 className="mb-3 font-display text-lg font-medium text-ink">Order history</h2>
      {loading ? (
        <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
      ) : (
        <OrderReportTable
          rows={rows}
          totals={totals}
          showCustomer={false}
          onStatusChanged={(ids, status) => {
            patchRows(ids, { status });
            void refresh({ silent: true });
          }}
        />
      )}
    </div>
  );
}
