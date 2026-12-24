import { useEffect, useMemo, useState } from 'react';
import { Pagination } from '../components/Pagination';
import { Tabs } from '../components/Tabs';
import { OrderQueueTable } from '../features/orders/components/OrderQueueTable';
import { useOrderReport } from '../features/orders/hooks/useOrderReport';
import type { ListOrdersParams } from '../api/orders';

type QueueFilter = 'active' | 'BOOKED' | 'SENT_TO_HQ' | 'READY_AT_STORE' | 'DELIVERED' | 'all';
type SearchField = 'all' | 'name' | 'challan' | 'customerCode' | 'amount';

const PAGE_SIZE = 20;

// Remember the last filter/search/page so leaving Orders and coming back lands
// where the user left off, not reset to page 1. Per-tab (sessionStorage), best-effort.
const VIEW_KEY = 'ordersView';
type SavedView = { filter: QueueFilter; field: SearchField; q: string; page: number };
function readView(): Partial<SavedView> {
  try {
    return JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? '{}') as Partial<SavedView>;
  } catch {
    return {};
  }
}

// Store-facing quick filters — the states a store counter actually acts on
// (collect→send, hand over, delivered). The HQ wash stages show under Active/All.
const FILTER_OPTIONS: Array<{ value: QueueFilter; label: string }> = [
  { value: 'active', label: 'Active' },
  { value: 'BOOKED', label: 'To send' },
  { value: 'SENT_TO_HQ', label: 'At HQ' },
  { value: 'READY_AT_STORE', label: 'Ready for pickup' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'all', label: 'All' },
];

const SEARCH_FIELDS: Array<{ value: SearchField; label: string; placeholder: string }> = [
  { value: 'all', label: 'All', placeholder: 'Name or challan no.' },
  { value: 'name', label: 'Name', placeholder: 'Customer name' },
  { value: 'challan', label: 'Challan', placeholder: 'e.g. NL02-9 or 9' },
  { value: 'customerCode', label: 'Customer ID', placeholder: 'e.g. NL04-C00007' },
  { value: 'amount', label: 'Price', placeholder: 'Order total ₹' },
];

export default function OrdersPage() {
  const saved = useMemo(readView, []);
  const [filter, setFilter] = useState<QueueFilter>(saved.filter ?? 'active');
  const [searchField, setSearchField] = useState<SearchField>(saved.field ?? 'all');
  const [searchText, setSearchText] = useState(saved.q ?? '');

  const params = useMemo<ListOrdersParams>(() => {
    const base: ListOrdersParams =
      filter === 'active' ? { activeOnly: true } : filter === 'all' ? {} : { status: filter };
    const q = searchText.trim();
    if (q) {
      // When searching, look across all statuses (drop the active/status filter).
      const search: ListOrdersParams = { limit: PAGE_SIZE };
      if (searchField === 'all') search.q = q;
      else if (searchField === 'name') search.customerName = q;
      else if (searchField === 'challan') search.challan = q;
      else if (searchField === 'customerCode') search.customerCode = q;
      else if (searchField === 'amount') search.amount = Number(q) || 0;
      return search;
    }
    return { ...base, limit: PAGE_SIZE };
  }, [filter, searchField, searchText]);

  const { rows, total, page, setPage, limit, loading, refresh, patchRows } = useOrderReport(params, saved.page ?? 1);

  // Persist the current view so returning to Orders restores it (best-effort).
  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_KEY, JSON.stringify({ filter, field: searchField, q: searchText, page }));
    } catch {
      /* private mode / storage disabled — just don't remember. */
    }
  }, [filter, searchField, searchText, page]);

  return (
    <div>
      <h1 className="mb-4 text-2xl">Orders</h1>

      {/* Search by customer name, customer ID, or order price. */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select
          value={searchField}
          onChange={(e) => {
            setPage(1);
            setSearchField(e.target.value as SearchField);
          }}
          className="rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        >
          {SEARCH_FIELDS.map((f) => (
            <option key={f.value} value={f.value}>
              Search by {f.label}
            </option>
          ))}
        </select>
        <input
          value={searchText}
          type={searchField === 'amount' ? 'number' : 'text'}
          placeholder={SEARCH_FIELDS.find((f) => f.value === searchField)?.placeholder}
          onChange={(e) => {
            setPage(1);
            setSearchText(e.target.value);
          }}
          className="min-w-[12rem] flex-1 rounded-md border border-ink/20 bg-cream px-3 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
        {searchText ? (
          <button type="button" onClick={() => setSearchText('')} className="text-sm font-medium text-pine hover:underline">
            Clear
          </button>
        ) : null}
      </div>

      {!searchText ? (
        <div className="mb-4">
          <Tabs
            options={FILTER_OPTIONS}
            value={filter}
            onChange={(next) => {
              setPage(1);
              setFilter(next);
            }}
          />
        </div>
      ) : null}

      {loading ? (
        <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
      ) : (
        <>
          <OrderQueueTable
            rows={rows}
            onStatusChanged={(ids, status) => {
              patchRows(ids, { status });
              void refresh({ silent: true });
            }}
          />
          <Pagination page={page} limit={limit} total={total} onPageChange={setPage} noun="orders" />
        </>
      )}
    </div>
  );
}
