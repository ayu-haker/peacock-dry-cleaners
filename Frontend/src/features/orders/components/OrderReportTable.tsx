import { Link } from 'react-router-dom';
import { OrderStatusBadge } from './OrderStatusBadge';
import { StatusControl } from './StatusControl';
import { formatIstDate, formatIstDateTime } from '../../../lib/datetime';
import { type OrderStatus } from '../../../lib/constants';
import { formatPaiseAsInr } from '../../../lib/money';
import type { OrderReportRow, OrderReportTotals } from '../../../api/orders';

interface OrderReportTableProps {
  rows: OrderReportRow[];
  totals: OrderReportTotals;
  /** Hide the customer column when the table is already scoped to one customer. */
  showCustomer?: boolean;
  /** Called after an inline status change with the moved id + new status, so the
   *  parent can patch the row optimistically. When omitted the status is read-only. */
  onStatusChanged?: (orderIds: string[], newStatus: OrderStatus) => void;
}

export function OrderReportTable({ rows, totals, showCustomer = true, onStatusChanged }: OrderReportTableProps) {
  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No orders found.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
      <table className="w-full min-w-[960px] border-collapse text-left text-sm">
        <thead>
          <tr className="bg-pine text-cream">
            <th className="px-3 py-2.5 font-medium">Date</th>
            <th className="px-3 py-2.5 font-medium">Order No.</th>
            {showCustomer ? <th className="px-3 py-2.5 font-medium">Customer</th> : null}
            <th className="px-3 py-2.5 font-medium">Phone</th>
            <th className="px-3 py-2.5 font-medium">Due date</th>
            <th className="px-3 py-2.5 font-medium">Status</th>
            <th className="px-3 py-2.5 text-right font-medium">Pcs</th>
            <th className="px-3 py-2.5 text-right font-medium">Gross</th>
            <th className="px-3 py-2.5 text-right font-medium">Paid</th>
            <th className="px-3 py-2.5 text-right font-medium">Balance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row._id} className="border-t border-ink/10 bg-cream">
              <td className="px-3 py-2.5 whitespace-nowrap text-ink/70">{formatIstDateTime(row.createdAt)}</td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                <Link to={`/orders/${row._id}/receipt`} className="font-medium text-pine hover:underline">
                  {row.orderRef}
                </Link>
              </td>
              {showCustomer ? (
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <Link to={`/customers/${row.customerId}`} className="text-ink hover:underline">
                    {row.customerName}
                  </Link>
                </td>
              ) : null}
              <td className="px-3 py-2.5 whitespace-nowrap text-ink/70">{row.customerPhone}</td>
              <td className="px-3 py-2.5 whitespace-nowrap text-ink/70">
                {row.expectedReadyAt ? formatIstDate(row.expectedReadyAt) : '—'}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                <OrderStatusBadge status={row.status} />
                {onStatusChanged ? (
                  <div className="mt-1">
                    <StatusControl
                      orderId={row._id}
                      status={row.status}
                      variant="select"
                      expectedCount={row.pieces}
                      onChanged={(newStatus) => onStatusChanged([row._id], newStatus)}
                    />
                  </div>
                ) : null}
              </td>
              <td className="px-3 py-2.5 text-right text-ink/80">{row.pieces}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(row.grossAmount)}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(row.paid)}</td>
              <td className="px-3 py-2.5 text-right font-medium text-ink">{formatPaiseAsInr(row.balance)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-ink/20 bg-ink/5 font-medium">
            <td className="px-3 py-2.5 text-ink" colSpan={showCustomer ? 6 : 5}>
              Totals
            </td>
            <td className="px-3 py-2.5 text-right text-ink">{totals.pieces}</td>
            <td className="px-3 py-2.5 text-right text-ink">{formatPaiseAsInr(totals.grossAmount)}</td>
            <td className="px-3 py-2.5 text-right text-ink">{formatPaiseAsInr(totals.paid)}</td>
            <td className="px-3 py-2.5 text-right text-ink">{formatPaiseAsInr(totals.balance)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
