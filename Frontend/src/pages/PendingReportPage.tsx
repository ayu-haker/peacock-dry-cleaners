import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatPaiseAsInr } from '../lib/money';
import { useReportQuery } from '../features/reports/hooks/useReportQuery';
import { DownloadExcelButton, Filter, ReportResults, reportFieldCls } from '../features/reports/components/ReportScaffold';
import * as reportsApi from '../api/reports';

export default function PendingReportPage() {
  const q = useReportQuery(reportsApi.getPendingReport);
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [valErr, setValErr] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const filters = (): reportsApi.PendingReportParams => ({
    search: search.trim() || undefined,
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
      await reportsApi.downloadReportFile('/reports/pending/export', filters(), 'pending-amount-report.xlsx');
    } finally {
      setDownloading(false);
    }
  }

  const rows = q.result?.rows ?? [];
  const totals = q.result?.totals;
  const offset = (q.page - 1) * q.limit;

  return (
    <div>
      <h1 className="mb-4 text-2xl text-pine">Pending Amount Report</h1>

      <div className="mb-4 grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Filter label="Customer Name">
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer" className={reportFieldCls} />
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
        rowCount={rows.length}
        page={q.page}
        limit={q.limit}
        total={q.result?.total ?? 0}
        onPageChange={q.goToPage}
        noun="customers"
      >
        <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="bg-pine text-cream">
                <th className="px-3 py-2.5 font-medium">S.No</th>
                <th className="px-3 py-2.5 font-medium">Customer Name</th>
                <th className="px-3 py-2.5 font-medium">Mobile</th>
                <th className="px-3 py-2.5 text-right font-medium">Orders</th>
                <th className="px-3 py-2.5 text-right font-medium">Total Due Amount</th>
                <th className="px-3 py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.customerId} className="border-t border-ink/10 bg-cream">
                  <td className="px-3 py-2 text-ink/60">{offset + i + 1}</td>
                  <td className="px-3 py-2 text-ink">{r.customerName}</td>
                  <td className="px-3 py-2 text-ink/70">{r.customerPhone}</td>
                  <td className="px-3 py-2 text-right text-ink/80">{r.orders}</td>
                  <td className="px-3 py-2 text-right font-medium text-ink">{formatPaiseAsInr(r.due)}</td>
                  <td className="px-3 py-2 text-right">
                    <Link
                      to={`/reports/stores/${r.storeId}/customers/${r.customerId}`}
                      className="text-sm font-medium text-pine hover:underline"
                    >
                      Detail
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
            {totals ? (
              <tfoot>
                <tr className="border-t-2 border-ink/20 bg-ink/5 font-semibold text-ink">
                  <td className="px-3 py-2" colSpan={4}>
                    TOTAL (all matching)
                  </td>
                  <td className="px-3 py-2 text-right">{formatPaiseAsInr(totals.due)}</td>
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
