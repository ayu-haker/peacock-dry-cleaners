import { Link } from 'react-router-dom';
import { formatIstDate } from '../../../lib/datetime';
import { formatPaiseAsInr } from '../../../lib/money';
import type { CustomerReportRow, CustomerReportTotals } from '../../../api/reports';

interface CustomerReportTableProps {
  rows: CustomerReportRow[];
  totals: CustomerReportTotals;
  /** Where a row links to — the customer's full order detail within this store's report. */
  linkTo: (customerId: string) => string;
}

/**
 * Level 2: a clean one-row-per-customer summary. Deliberately narrow — the
 * per-order detail (order no., due date, status, pcs, gross/paid/balance)
 * lives one click deeper so this list stays scannable.
 */
export function CustomerReportTable({ rows, totals, linkTo }: CustomerReportTableProps) {
  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No customers with orders yet.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
      <table className="w-full min-w-[720px] border-collapse text-left text-sm">
        <thead>
          <tr className="bg-pine text-cream">
            <th className="px-3 py-2.5 font-medium">Customer ID</th>
            <th className="px-3 py-2.5 font-medium">Name</th>
            <th className="px-3 py-2.5 font-medium">Phone</th>
            <th className="px-3 py-2.5 text-right font-medium">Orders</th>
            <th className="px-3 py-2.5 text-right font-medium">Pcs</th>
            <th className="px-3 py-2.5 text-right font-medium">Gross</th>
            <th className="px-3 py-2.5 text-right font-medium">Paid</th>
            <th className="px-3 py-2.5 text-right font-medium">Balance</th>
            <th className="px-3 py-2.5 font-medium">Last order</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.customerId} className="border-t border-ink/10 bg-cream">
              <td className="px-3 py-2.5 whitespace-nowrap text-ink/60">{row.customerCode}</td>
              <td className="px-3 py-2.5 whitespace-nowrap">
                <Link to={linkTo(row.customerId)} className="font-medium text-pine hover:underline">
                  {row.customerName}
                </Link>
                {row.activeOrders > 0 ? (
                  <span className="ml-2 text-xs text-ink/50">{row.activeOrders} in shop</span>
                ) : null}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap text-ink/70">{row.phone}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{row.orderCount}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{row.pieces}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(row.gross)}</td>
              <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(row.paid)}</td>
              <td
                className={
                  'px-3 py-2.5 text-right font-medium ' + (row.balance > 0 ? 'text-rust' : 'text-ink/40')
                }
              >
                {formatPaiseAsInr(row.balance)}
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap text-ink/60">
                {row.lastOrderAt ? formatIstDate(row.lastOrderAt) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-ink/20 bg-ink/5 font-medium">
            <td className="px-3 py-2.5 text-ink" colSpan={3}>
              Totals · {totals.customers} customers
            </td>
            <td className="px-3 py-2.5 text-right text-ink">{totals.orderCount}</td>
            <td className="px-3 py-2.5 text-right text-ink">{totals.pieces}</td>
            <td className="px-3 py-2.5 text-right text-ink">{formatPaiseAsInr(totals.gross)}</td>
            <td className="px-3 py-2.5 text-right text-ink">{formatPaiseAsInr(totals.paid)}</td>
            <td className="px-3 py-2.5 text-right text-ink">{formatPaiseAsInr(totals.balance)}</td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
