import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import * as ordersApi from '../../../api/orders';
import type { ListOrdersParams, OrderReportRow, OrderReportTotals } from '../../../api/orders';
import { cachedFetch, getCachedValue, invalidateCache } from '../../../lib/cache';

const EMPTY_TOTALS: OrderReportTotals = { pieces: 0, grossAmount: 0, discount: 0, netAmount: 0, paid: 0, balance: 0 };
const DEFAULT_PAGE_SIZE = 20;

export function useOrderReport(fixedParams: ListOrdersParams = {}, initialPage = 1) {
  const [filters, setFilters] = useState<ListOrdersParams>({});
  const [page, setPage] = useState(initialPage);
  const abortRef = useRef<AbortController | null>(null);

  const limit = fixedParams.limit ?? DEFAULT_PAGE_SIZE;

  // Callers usually pass a fresh object literal each render; key off its
  // contents so the effect doesn't re-fire on every parent re-render.
  const fixedKey = JSON.stringify(fixedParams);
  const stableFixed = useMemo(() => JSON.parse(fixedKey) as ListOrdersParams, [fixedKey]);

  const queryParams = useMemo(
    () => ({ ...stableFixed, ...filters, page, limit }),
    [stableFixed, filters, page, limit],
  );
  const cacheKey = `orders:${JSON.stringify(queryParams)}`;

  // Instant cache hydration: if already visited this tab/page, load cached data immediately (0ms)
  const cachedInitial = getCachedValue<{ orders: OrderReportRow[]; totals: OrderReportTotals; total: number }>(cacheKey);

  const [rows, setRows] = useState<OrderReportRow[]>(() => cachedInitial?.orders ?? []);
  const [totals, setTotals] = useState<OrderReportTotals>(() => cachedInitial?.totals ?? EMPTY_TOTALS);
  const [total, setTotal] = useState<number>(() => cachedInitial?.total ?? 0);
  const [loading, setLoading] = useState<boolean>(() => !cachedInitial);

  // Sync state when cacheKey changes
  useEffect(() => {
    const cached = getCachedValue<{ orders: OrderReportRow[]; totals: OrderReportTotals; total: number }>(cacheKey);
    if (cached) {
      setRows(cached.orders);
      setTotals(cached.totals);
      setTotal(cached.total);
      setLoading(false);
    }
  }, [cacheKey]);

  // `silent` refetches without the loading flash — used to reconcile the list
  // after an optimistic status change, so the table never blanks to "Loading…".
  const refresh = useCallback(
    async (opts?: { silent?: boolean; force?: boolean }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const cached = getCachedValue<{ orders: OrderReportRow[]; totals: OrderReportTotals; total: number }>(cacheKey);
      if (!opts?.silent && !cached) setLoading(true);

      try {
        const result = await cachedFetch(
          cacheKey,
          () => ordersApi.listOrders(queryParams, controller.signal),
          { staleTime: 30_000, force: opts?.force },
        );
        setRows(result.orders);
        setTotals(result.totals);
        setTotal(result.total);
        setLoading(false);
      } catch (err) {
        // Cancelled means a newer request superseded this one — not an error.
        if (!axios.isCancel(err)) setLoading(false);
      }
    },
    [cacheKey, queryParams],
  );

  /**
   * Optimistically patch rows already on screen (e.g. a status change) so the
   * UI updates instantly; a silent refresh then reconciles filters/totals.
   */
  const patchRows = useCallback((ids: string[], patch: Partial<OrderReportRow>) => {
    invalidateCache('orders:');
    const idSet = new Set(ids);
    setRows((prev) => prev.map((r) => (idSet.has(r._id) ? { ...r, ...patch } : r)));
  }, []);

  useEffect(() => {
    const handle = setTimeout(() => void refresh(), 150);
    return () => clearTimeout(handle);
  }, [refresh]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function updateFilters(next: ListOrdersParams) {
    setPage(1);
    setFilters(next);
  }

  return { rows, totals, total, page, setPage, limit, loading, filters, updateFilters, refresh, patchRows };
}
