import { Link } from 'react-router-dom';
import { OrderStatusBadge } from './OrderStatusBadge';
import { StatusControl } from './StatusControl';
import { BulkStatusBar } from './BulkStatusBar';
import { useRowSelection } from '../hooks/useRowSelection';
import { useAuth } from '../../../hooks/useAuth';
import { can } from '../../../lib/permissions';
import { formatIstDate } from '../../../lib/datetime';
import { type OrderStatus } from '../../../lib/constants';
import { formatPaiseAsInr } from '../../../lib/money';
import type { OrderReportRow } from '../../../api/orders';

interface OrderQueueTableProps {
  rows: OrderReportRow[];
  /** Called after a status change (single or bulk) with the moved ids + new status,
   *  so the parent can patch rows optimistically and silently reconcile. */
  onStatusChanged?: (orderIds: string[], newStatus: OrderStatus) => void;
}

const DONE: OrderStatus[] = ['READY_AT_STORE', 'DELIVERED', 'CLOSED', 'CANCELLED'];

export function OrderQueueTable({ rows, onStatusChanged }: OrderQueueTableProps) {
  const { user } = useAuth();
  const showMoney = can(user, 'view_money');
  const { selectedIds, toggle, clear, setAll } = useRowSelection(rows);
  const selectable = Boolean(onStatusChanged);

  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No orders here.</p>;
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
        <table className="w-full min-w-[1000px] border-collapse text-left text-sm">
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
              <th className="px-3 py-2.5 font-medium">Order No.</th>
              <th className="px-3 py-2.5 font-medium">Name</th>
              <th className="px-3 py-2.5 font-medium">Challan No.</th>
              <th className="px-3 py-2.5 font-medium">Order Date</th>
              <th className="px-3 py-2.5 font-medium">Due Date</th>
              <th className="px-3 py-2.5 text-right font-medium">Total Pcs</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              {showMoney ? (
                <>
                  <th className="px-3 py-2.5 text-right font-medium">Amount Paid</th>
                  <th className="px-3 py-2.5 text-right font-medium">Discount</th>
                  <th className="px-3 py-2.5 text-right font-medium">Balance</th>
                </>
              ) : null}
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
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <Link to={`/orders/${row._id}/receipt`} className="font-medium text-pine hover:underline">
                      {row.orderRef}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-ink">
                    {row.customerName}
                    <span className="block text-xs text-ink/50">{row.customerCode}</span>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-ink/80">{row.challanNo}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-ink/70">{formatIstDate(row.createdAt)}</td>
                  <td className={'px-3 py-2.5 whitespace-nowrap ' + (overdue ? 'text-rust font-medium' : 'text-ink/70')}>
                    {row.expectedReadyAt ? formatIstDate(row.expectedReadyAt) : '—'}
                    {overdue ? ' (late)' : ''}
                  </td>
                  <td className="px-3 py-2.5 text-right text-ink/80">{row.pieces}</td>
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
                  {showMoney ? (
                    <>
                      <td className="px-3 py-2.5 text-right text-ink/80">{formatPaiseAsInr(row.paid)}</td>
                      <td className="px-3 py-2.5 text-right text-ink/80">{row.discount ? formatPaiseAsInr(row.discount) : '—'}</td>
                      <td className="px-3 py-2.5 text-right font-medium text-ink">{formatPaiseAsInr(row.balance)}</td>
                    </>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
