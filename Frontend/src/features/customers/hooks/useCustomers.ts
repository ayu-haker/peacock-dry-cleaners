import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import * as customersApi from '../../../api/customers';
import type { Customer } from '../../../api/customers';

const PAGE_SIZE = 20;

export function useCustomers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    // Cancel any in-flight request so fast typing/paging can't pile up or
    // land out of order (AGENTS.md §11).
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const result = await customersApi.listCustomers(
        { search: search || undefined, page, limit: PAGE_SIZE },
        controller.signal,
      );
      setCustomers(result.customers);
      setTotal(result.total);
      setLoading(false);
    } catch (err) {
      // A cancelled request isn't a failure — a newer one is already running.
      if (!axios.isCancel(err)) setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    const handle = setTimeout(() => void refresh(), search ? 300 : 0);
    return () => clearTimeout(handle);
  }, [refresh, search]);

  useEffect(() => () => abortRef.current?.abort(), []);

  /** Searching should always restart at page 1, or you can land on an empty page. */
  const updateSearch = useCallback((value: string) => {
    setPage(1);
    setSearch(value);
  }, []);

  return { customers, total, page, setPage, limit: PAGE_SIZE, loading, search, setSearch: updateSearch, refresh };
}
