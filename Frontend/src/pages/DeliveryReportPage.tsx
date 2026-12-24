import { useState } from 'react';
import { formatIstDate, formatIstDateTime } from '../lib/datetime';
import { useReportQuery } from '../features/reports/hooks/useReportQuery';
import { DownloadExcelButton, Filter, ReportResults, reportFieldCls } from '../features/reports/components/ReportScaffold';
import * as reportsApi from '../api/reports';

export default function DeliveryReportPage() {
  const q = useReportQuery(reportsApi.getDeliveryReport);
  const [search, setSearch] = useState('');
  const [orderNumber, setOrderNumber] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [valErr, setValErr] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const filters = (): reportsApi.DeliveryReportParams => ({
    search: search.trim() || undefined,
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
      await reportsApi.downloadReportFile('/reports/delivery/export', filters(), 'delivery-report.xlsx');
    } finally {
      setDownloading(false);
    }
  }

  const rows = q.result?.rows ?? [];
  const totals = q.result?.totals;

  return (
    <div>
      <h1 className="mb-4 text-2xl text-pine">Delivery Report</h1>

      <div className="mb-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Filter label="Customer Name">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer" className={reportFieldCls} />
        </Filter>
        <Filter label="Order Number">
          <input value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="Search by order" className={reportFieldCls} />
        </Filter>
        <Filter label="Delivery Date (From)">
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={reportFieldCls} />
        </Filter>
        <Filter label="Delivery Date (To)">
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
        noun="deliveries"
      >
        <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
          <table className="w-full min-w-[880px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-pine text-cream">
                <th className="px-3 py-2.5 font-medium">Order Date</th>
                <th className="px-3 py-2.5 font-medium">Delivery Date</th>
                <th className="px-3 py-2.5 font-medium">Order No</th>
                <th className="px-3 py-2.5 font-medium">Customer Name</th>
                <th className="px-3 py-2.5 font-medium">Address</th>
                <th className="px-3 py-2.5 font-medium">Mobile</th>
                <th className="px-3 py-2.5 text-right font-medium">Pcs Delivered</th>
                <th className="px-3 py-2.5 text-right font-medium">Pcs Balance</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.orderId} className="border-t border-ink/10 bg-cream">
                  <td className="px-3 py-2 whitespace-nowrap text-ink/70">{formatIstDateTime(r.createdAt)}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-ink/70">{r.deliveredAt ? formatIstDate(r.deliveredAt) : '—'}</td>
                  <td className="px-3 py-2 whitespace-nowrap font-medium text-pine">{r.orderRef}</td>
                  <td className="px-3 py-2 text-ink">{r.customerName}</td>
                  <td className="px-3 py-2 text-ink/70">{r.customerAddress || '—'}</td>
                  <td className="px-3 py-2 text-ink/70">{r.customerPhone}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{r.pcsDelivered}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{r.pcsBalance}</td>
                </tr>
              ))}
            </tbody>
            {totals ? (
              <tfoot>
                <tr className="border-t-2 border-ink/20 bg-ink/5 font-semibold text-ink">
                  <td className="px-3 py-2" colSpan={6}>
                    Total (all matching)
                  </td>
                  <td className="px-3 py-2 text-right">{totals.pcsDelivered}</td>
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
