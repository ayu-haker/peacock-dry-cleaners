import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import * as expensesApi from '../../../api/expenses';
import type { Expense } from '../../../api/expenses';

const PAGE_SIZE = 10;

export function useExpenses() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    // Cancel any in-flight request so fast typing/paging can't land out of order.
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const result = await expensesApi.listExpenses(
        { search: search || undefined, page, limit: PAGE_SIZE },
        controller.signal,
      );
      setExpenses(result.expenses);
      setTotal(result.total);
      setLoading(false);
    } catch (err) {
      if (!axios.isCancel(err)) setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    const handle = setTimeout(() => void refresh(), search ? 300 : 0);
    return () => clearTimeout(handle);
  }, [refresh, search]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const updateSearch = useCallback((value: string) => {
    setPage(1);
    setSearch(value);
  }, []);

  return { expenses, total, page, setPage, limit: PAGE_SIZE, loading, search, setSearch: updateSearch, refresh };
}
