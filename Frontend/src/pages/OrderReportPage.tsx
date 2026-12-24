import { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import { formatIstDate, formatIstDateTime } from '../lib/datetime';
import { formatPaiseAsInr } from '../lib/money';
import { useReportQuery } from '../features/reports/hooks/useReportQuery';
import { DownloadExcelButton, Filter, ReportResults, reportFieldCls } from '../features/reports/components/ReportScaffold';
import * as reportsApi from '../api/reports';

export default function OrderReportPage() {
  const { user } = useAuth();
  const isHq = user?.role === 'super_admin';
  const q = useReportQuery(reportsApi.getOrderReport);
  const [customerName, setCustomerName] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [valErr, setValErr] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const filters = (): reportsApi.OrderReportParams => ({
    customerName: customerName.trim() || undefined,
    orderNumber: orderNumber.trim() || undefined,
    dateFrom: from || undefined,
    dateTo: to || undefined,
  });

  function validate(): boolean {
    if (from && to && from > to) {
      setValErr('“From” date must be on or before “To” date.');
      return false;
    }
    setValErr(null);
    return true;
  }

  function onSearch() {
    if (validate()) q.search(filters());
  }

  async function onDownload() {
    if (!validate()) return;
    setDownloading(true);
    try {
      await reportsApi.downloadReportFile('/reports/orders/export', filters(), 'order-report.xlsx');
    } finally {
      setDownloading(false);
    }
  }

  const orders = q.result?.orders ?? [];
  const totals = q.result?.totals;

  return (
    <div>
      <h1 className="mb-4 text-2xl text-pine">Order Report</h1>

      <div className="mb-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Filter label="Customer Name">
          <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Search customer" className={reportFieldCls} />
        </Filter>
        <Filter label="Order Number">
          <input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="Search by order" className={reportFieldCls} />
        </Filter>
        <Filter label="Order Date (From)">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={reportFieldCls} />
        </Filter>
        <Filter label="Order Date (To)">
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={reportFieldCls} />
        </Filter>
        <button type="button" onClick={onSearch} className="btn-primary h-[38px]">
          Search
        </button>
      </div>
      {valErr ? <p className="mb-3 text-sm text-rust">{valErr}</p> : null}

      <div className="mb-3 flex justify-end">
        <DownloadExcelButton onClick={onDownload} busy={downloading} disabled={!q.hasSearched} />
      </div>

      <ReportResults
        loading={q.loading}
        error={q.error}
        hasSearched={q.hasSearched}
        rowCount={orders.length}
        page={q.page}
        limit={q.limit}
        total={q.result?.total ?? 0}
        onPageChange={q.goToPage}
        noun="orders"
      >
        <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
          <table className="w-full min-w-[980px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-pine text-cream">
                <th className="px-3 py-2.5 font-medium">Order Date</th>
                <th className="px-3 py-2.5 font-medium">Order No</th>
                {isHq ? <th className="px-3 py-2.5 font-medium">Store</th> : null}
                <th className="px-3 py-2.5 font-medium">Name</th>
                <th className="px-3 py-2.5 font-medium">Phone</th>
                <th className="px-3 py-2.5 font-medium">Due Date</th>
                <th className="px-3 py-2.5 text-right font-medium">Pcs</th>
                <th className="px-3 py-2.5 text-right font-medium">Gross</th>
                <th className="px-3 py-2.5 text-right font-medium">Discount</th>
                <th className="px-3 py-2.5 text-right font-medium">Net</th>
                <th className="px-3 py-2.5 text-right font-medium">Paid</th>
                <th className="px-3 py-2.5 text-right font-medium">Balance</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o._id} className="border-t border-ink/10 bg-cream">
                  <td className="px-3 py-2 whitespace-nowrap text-ink/70">{formatIstDateTime(o.createdAt)}</td>
                  <td className="px-3 py-2 whitespace-nowrap font-medium text-pine">{o.orderRef}</td>
                  {isHq ? <td className="px-3 py-2 text-ink/70">{o.storeName}</td> : null}
                  <td className="px-3 py-2 text-ink">{o.customerName}</td>
                  <td className="px-3 py-2 text-ink/70">{o.customerPhone}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-ink/70">{o.expectedReadyAt ? formatIstDate(o.expectedReadyAt) : '—'}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{o.pieces}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{formatPaiseAsInr(o.grossAmount)}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{formatPaiseAsInr(o.discount)}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{formatPaiseAsInr(o.netAmount)}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{formatPaiseAsInr(o.paid)}</td>
                  <td className="px-3 py-2 text-right font-medium text-ink">{formatPaiseAsInr(o.balance)}</td>
                </tr>
              ))}
            </tbody>
            {totals ? (
              <tfoot>
                <tr className="border-t-2 border-ink/20 bg-ink/5 font-semibold text-ink">
                  <td className="px-3 py-2" colSpan={isHq ? 6 : 5}>
                    TOTAL (all matching)
                  </td>
                  <td className="px-3 py-2 text-right">{totals.pieces}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.grossAmount)}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.discount)}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.netAmount)}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.paid)}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.balance)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </ReportResults>
    </div>
  );
}
