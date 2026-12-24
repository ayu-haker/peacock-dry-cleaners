import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import * as reportsApi from '../../../api/reports';
import type { CustomerReportRow, CustomerReportTotals } from '../../../api/reports';

const EMPTY_TOTALS: CustomerReportTotals = {
  customers: 0,
  orderCount: 0,
  pieces: 0,
  gross: 0,
  paid: 0,
  balance: 0,
};

const PAGE_SIZE = 20;

export function useCustomerReport(storeId?: string, search?: string) {
  const [rows, setRows] = useState<CustomerReportRow[]>([]);
  const [totals, setTotals] = useState<CustomerReportTotals>(EMPTY_TOTALS);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  // A new search means the old page number is meaningless — restart at 1.
  useEffect(() => {
    setPage(1);
  }, [search, storeId]);

  const refresh = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const result = await reportsApi.getCustomerReport(
        { storeId, search: search || undefined, page, limit: PAGE_SIZE },
        controller.signal,
      );
      setRows(result.customers);
      setTotals(result.totals);
      setTotal(result.total);
      setLoading(false);
    } catch (err) {
      if (!axios.isCancel(err)) setLoading(false);
    }
  }, [storeId, search, page]);

  useEffect(() => {
    const handle = setTimeout(() => void refresh(), search ? 300 : 0);
    return () => clearTimeout(handle);
  }, [refresh, search]);

  useEffect(() => () => abortRef.current?.abort(), []);

  return { rows, totals, total, page, setPage, limit: PAGE_SIZE, loading };
}
