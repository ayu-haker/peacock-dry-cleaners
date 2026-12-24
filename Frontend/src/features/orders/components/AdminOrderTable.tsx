import { Link } from 'react-router-dom';
import { OrderStatusBadge } from './OrderStatusBadge';
import { StatusControl } from './StatusControl';
import { BulkStatusBar } from './BulkStatusBar';
import { useRowSelection } from '../hooks/useRowSelection';
import { formatIstDate } from '../../../lib/datetime';
import { type OrderStatus } from '../../../lib/constants';
import { formatPaiseAsInr } from '../../../lib/money';
import type { OrderReportRow } from '../../../api/orders';

interface AdminOrderTableProps {
  rows: OrderReportRow[];
  /** Hide the store column when the list is already scoped to one store. */
  showStore?: boolean;
  /** Called after a status change (single or bulk) with the moved ids + new status.
   *  When omitted the status column is read-only (no dropdown, no selection). */
  onStatusChanged?: (orderIds: string[], newStatus: OrderStatus) => void;
}

const DONE: OrderStatus[] = ['READY_AT_STORE', 'DELIVERED', 'CLOSED', 'CANCELLED'];

/**
 * HQ's order tracker. Payment stays with the store, but HQ can advance its own
 * wash steps inline (receive → process → QC → dispatch, hold/cancel) — one
 * order or many via the selection checkboxes. The dropdown + bulk bar are
 * role-gated through nextStatusesFor, so HQ only sees the moves it owns.
 */
export function AdminOrderTable({ rows, showStore = true, onStatusChanged }: AdminOrderTableProps) {
  const { selectedIds, toggle, clear, setAll } = useRowSelection(rows);
  const selectable = Boolean(onStatusChanged);

  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No orders in this bucket.</p>;
  }

  const allChecked = selectable && selectedIds.size === rows.length;
  const selectedRows = rows.filter((r) => selectedIds.has(r._id));

  return (
    <>
      {selectable && selectedIds.size > 0 ? (
        <BulkStatusBar
          selectedRows={selectedRows}
          onApplied={(ids, status) => {
            onStatusChanged?.(ids, status);
            clear();
          }}
          onClear={clear}
        />
      ) : null}

      <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
        <table className="w-full min-w-[1040px] border-collapse text-left text-sm">
          <thead>
            <tr className="bg-pine text-cream">
              {selectable ? (
                <th className="px-3 py-2.5">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={allChecked}
                    onChange={(e) => setAll(e.target.checked)}
                    className="h-4 w-4 cursor-pointer accent-pine"
                  />
                </th>
              ) : null}
              {showStore ? <th className="px-3 py-2.5 font-medium">Store</th> : null}
              <th className="px-3 py-2.5 font-medium">Order No.</th>
              <th className="px-3 py-2.5 font-medium">Customer</th>
              <th className="px-3 py-2.5 font-medium">Booked</th>
              <th className="px-3 py-2.5 font-medium">Due</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 text-right font-medium">Pcs</th>
              <th className="px-3 py-2.5 text-right font-medium">Gross</th>
              <th className="px-3 py-2.5 text-right font-medium">Paid</th>
              <th className="px-3 py-2.5 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const overdue =
                row.expectedReadyAt !== null && new Date(row.expectedReadyAt) < new Date() && !DONE.includes(row.status);
              const checked = selectedIds.has(row._id);
              return (
                <tr key={row._id} className={'border-t border-ink/10 ' + (checked ? 'bg-pine/5' : 'bg-cream')}>
                  {selectable ? (
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Select ${row.orderRef}`}
                        checked={checked}
                        onChange={() => toggle(row._id)}
                        className="h-4 w-4 cursor-pointer accent-pine"
                      />
                    </td>
                  ) : null}
                  {showStore ? (
                    <td className="px-3 py-2.5 whitespace-nowrap text-ink/70">{row.storeCode}</td>
                  ) : null}
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Link to={`/orders/${row._id}/receipt`} className="font-medium text-pine hover:underline">
                      {row.orderRef}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className="text-ink">{row.customerName}</span>
                    <span className="ml-2 text-xs text-ink/50">{row.customerCode}</span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-ink/70">{formatIstDate(row.createdAt)}</td>
                  <td className={'px-3 py-2.5 whitespace-nowrap ' + (overdue ? 'font-medium text-rust' : 'text-ink/70')}>
                    {row.expectedReadyAt ? formatIstDate(row.expectedReadyAt) : '—'}
                    {overdue ? ' (late)' : ''}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <OrderStatusBadge status={row.status} />
                    {selectable ? (
                      <div className="mt-1">
                        <StatusControl
                          orderId={row._id}
                          status={row.status}
                          variant="select"
                          expectedCount={row.pieces}
                          onChanged={(newStatus) => onStatusChanged?.([row._id], newStatus)}
                        />
                      </div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-right text-ink/80">{row.pieces}</td>
                  <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(row.grossAmount)}</td>
                  <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(row.paid)}</td>
                  <td
                    className={'px-3 py-2.5 text-right font-medium ' + (row.balance > 0 ? 'text-rust' : 'text-ink/40')}
                  >
                    {formatPaiseAsInr(row.balance)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
