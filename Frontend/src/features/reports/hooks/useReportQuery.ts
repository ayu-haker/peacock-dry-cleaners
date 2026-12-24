import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { extractErrorMessage } from '../../../lib/apiError';

export const REPORT_PAGE_SIZE = 30;

interface Paged {
  total: number;
  page: number;
  limit: number;
}

/**
 * Shared report data-fetching: nothing loads until `search()` is called, the
 * committed filters are reused across pages (page changes re-fetch the same
 * filters), a new search resets to page 1, and each run aborts the previous one
 * so repeated/overlapping requests can't pile up or land out of order.
 */
export function useReportQuery<P extends object, R extends Paged>(
  fetcher: (params: P & { page: number; limit: number }, signal: AbortSignal) => Promise<R>,
) {
  const [result, setResult] = useState<R | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [page, setPage] = useState(1);
  const committed = useRef<P | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(
    async (params: P, pageToLoad: number) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLoading(true);
      setError(null);
      try {
        const r = await fetcher({ ...params, page: pageToLoad, limit: REPORT_PAGE_SIZE }, controller.signal);
        setResult(r);
        setPage(r.page);
        setHasSearched(true);
        setLoading(false);
      } catch (e) {
        if (!axios.isCancel(e)) {
          setError(extractErrorMessage(e));
          setResult(null);
          setHasSearched(true);
          setLoading(false);
        }
      }
    },
    [fetcher],
  );

  /** Run a fresh search from page 1 with these filters (also the export filters). */
  const search = useCallback(
    (params: P) => {
      committed.current = params;
      void run(params, 1);
    },
    [run],
  );

  /** Re-fetch another page of the SAME committed filters. */
  const goToPage = useCallback(
    (p: number) => {
      if (committed.current) void run(committed.current, p);
    },
    [run],
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  return { result, loading, error, hasSearched, page, limit: REPORT_PAGE_SIZE, search, goToPage, committed };
}
