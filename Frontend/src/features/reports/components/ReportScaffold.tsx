import type { ReactNode } from 'react';
import { Pagination } from '../../../components/Pagination';

export const reportFieldCls =
  'w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine';

/** A labelled filter input cell for the report filter bar. */
export function Filter({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label className="mb-1 block text-sm font-medium text-ink/80">{label}</label>
      {children}
    </div>
  );
}

export function DownloadExcelButton({
  onClick,
  disabled,
  busy,
}: {
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      className="rounded-md bg-pine px-4 py-2 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-40"
    >
      {busy ? 'Preparing…' : 'Download Excel'}
    </button>
  );
}

/**
 * The results area shared by every report: nothing until the first Search, then
 * a loading / error / empty / table+pagination state. Keeps every report's
 * behaviour identical.
 */
export function ReportResults({
  loading,
  error,
  hasSearched,
  rowCount,
  page,
  limit,
  total,
  onPageChange,
  noun,
  children,
}: {
  loading: boolean;
  error: string | null;
  hasSearched: boolean;
  rowCount: number;
  page: number;
  limit: number;
  total: number;
  onPageChange: (page: number) => void;
  noun: string;
  children: ReactNode;
}) {
  if (loading) return <p className="py-12 text-center text-sm text-ink/50">Loading…</p>;
  if (error) return <p className="py-12 text-center text-sm text-rust">{error}</p>;
  if (!hasSearched) {
    return (
      <p className="py-12 text-center text-sm text-ink/50">
        Choose your filters and click <span className="font-medium text-ink/70">Search</span> to load the report.
      </p>
    );
  }
  if (rowCount === 0) {
    return <p className="py-12 text-center text-sm text-ink/50">No records match the selected filters.</p>;
  }
  return (
    <>
      {children}
      <Pagination page={page} limit={limit} total={total} onPageChange={onPageChange} noun={noun} />
    </>
  );
}
