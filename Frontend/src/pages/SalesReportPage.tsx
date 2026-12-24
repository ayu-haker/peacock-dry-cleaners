import { useState } from 'react';
import { formatIstDate, formatIstDateTime } from '../lib/datetime';
import { formatPaiseAsInr } from '../lib/money';
import { useReportQuery } from '../features/reports/hooks/useReportQuery';
import { DownloadExcelButton, Filter, ReportResults, reportFieldCls } from '../features/reports/components/ReportScaffold';
import * as reportsApi from '../api/reports';

const METHOD_LABELS: Record<string, string> = { cash: 'Cash', upi: 'UPI', wallet: 'Wallet' };

export default function SalesReportPage() {
  const q = useReportQuery(reportsApi.getSalesReport);
  const [search, setSearch] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [method, setMethod] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [valErr, setValErr] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const filters = (): reportsApi.SalesReportParams => ({
    search: search.trim() || undefined,
    orderNumber: orderNumber.trim() || undefined,
    method: method || undefined,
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
      await reportsApi.downloadReportFile('/reports/sales/export', filters(), 'sales-report.xlsx');
    } finally {
      setDownloading(false);
    }
  }

  const rows = q.result?.rows ?? [];
  const totals = q.result?.totals;

  return (
    <div>
      <h1 className="mb-4 text-2xl text-pine">Sales / Payment Report</h1>

      <div className="mb-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <Filter label="Customer Name">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer" className={reportFieldCls} />
        </Filter>
        <Filter label="Order Number">
          <input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="Search by order" className={reportFieldCls} />
        </Filter>
        <Filter label="Payment Mode">
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={reportFieldCls}>
            <option value="">All</option>
            <option value="cash">Cash</option>
            <option value="upi">UPI</option>
            <option value="wallet">Wallet</option>
          </select>
        </Filter>
        <Filter label="Payment Date (From)">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={reportFieldCls} />
        </Filter>
        <Filter label="Payment Date (To)">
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
        rowCount={rows.length}
        page={q.page}
        limit={q.limit}
        total={q.result?.total ?? 0}
        onPageChange={q.goToPage}
        noun="payments"
      >
        <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
          <table className="w-full min-w-[1000px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-pine text-cream">
                <th className="px-3 py-2.5 font-medium">Order Date</th>
                <th className="px-3 py-2.5 font-medium">Payment Date</th>
                <th className="px-3 py-2.5 font-medium">Order No</th>
                <th className="px-3 py-2.5 font-medium">Customer</th>
                <th className="px-3 py-2.5 font-medium">Mobile</th>
                <th className="px-3 py-2.5 text-right font-medium">Gross</th>
                <th className="px-3 py-2.5 text-right font-medium">Advance</th>
                <th className="px-3 py-2.5 text-right font-medium">Paid</th>
                <th className="px-3 py-2.5 text-right font-medium">Refund</th>
                <th className="px-3 py-2.5 text-right font-medium">Balance</th>
                <th className="px-3 py-2.5 font-medium">Payment Mode</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.orderId} className="border-t border-ink/10 bg-cream">
                  <td className="px-3 py-2 whitespace-nowrap text-ink/70">{formatIstDate(r.createdAt)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-ink/70">{formatIstDateTime(r.paymentDate)}</td>
                  <td className="px-3 py-2 whitespace-nowrap font-medium text-pine">{r.orderRef}</td>
                  <td className="px-3 py-2 text-ink">{r.customerName}</td>
                  <td className="px-3 py-2 text-ink/70">{r.customerPhone}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{formatPaiseAsInr(r.gross)}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{formatPaiseAsInr(r.advance)}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{formatPaiseAsInr(r.paid)}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{formatPaiseAsInr(r.refund)}</td>
                  <td className="px-3 py-2 text-right font-medium text-ink">{formatPaiseAsInr(r.balance)}</td>
                  <td className="px-3 py-2 text-ink/70">{r.methods.split(', ').map((m) => METHOD_LABELS[m] ?? m).join(', ')}</td>
                </tr>
              ))}
            </tbody>
            {totals ? (
              <tfoot>
                <tr className="border-t-2 border-ink/20 bg-ink/5 font-semibold text-ink">
                  <td className="px-3 py-2" colSpan={5}>
                    TOTAL (all matching)
                  </td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.gross)}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.advance)}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.paid)}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.refund)}</td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.balance)}</td>
                  <td className="px-3 py-2" />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </ReportResults>
    </div>
  );
}
