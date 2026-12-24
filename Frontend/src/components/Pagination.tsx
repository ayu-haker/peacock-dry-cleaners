interface PaginationProps {
  page: number;
  limit: number;
  /** Total matching rows across all pages (from the server, not the current page length). */
  total: number;
  onPageChange: (page: number) => void;
  /** What's being counted, e.g. "orders" / "customers". */
  noun?: string;
}

/**
 * Server-side pagination control. Always shows the true total from the API
 * so a truncated page can never be mistaken for the whole list.
 */
export function Pagination({ page, limit, total, onPageChange, noun = 'entries' }: PaginationProps) {
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);
  const lastPage = Math.max(Math.ceil(total / limit), 1);

  if (total <= limit) {
    return (
      <p className="mt-3 text-sm text-ink/60">
        {total === 0 ? `No ${noun}` : `${total} ${noun}`}
      </p>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-ink/60">
      <p>
        Showing {start}–{end} of {total} {noun}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="rounded px-3 py-1.5 font-medium text-ink/70 ring-1 ring-ink/15 hover:bg-ink/5 disabled:opacity-40"
        >
          Previous
        </button>
        <span className="text-ink/50">
          Page {page} of {lastPage}
        </span>
        <button
          type="button"
          disabled={page >= lastPage}
          onClick={() => onPageChange(page + 1)}
          className="rounded px-3 py-1.5 font-medium text-ink/70 ring-1 ring-ink/15 hover:bg-ink/5 disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  );
}
