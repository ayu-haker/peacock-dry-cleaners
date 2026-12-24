import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card } from '../components/Card';
import { Pagination } from '../components/Pagination';
import { Tabs } from '../components/Tabs';
import { AdminOrderTable } from '../features/orders/components/AdminOrderTable';
import { useOrderReport } from '../features/orders/hooks/useOrderReport';
import { useOverview } from '../features/dashboard/hooks/useOverview';
import * as ordersApi from '../api/orders';
import type { ListOrdersParams, OrderBucket, OrderBucketCounts } from '../api/orders';

const PAGE_SIZE = 20;
const ALL_STORES = 'all';

type Bucket = OrderBucket | 'all';
type SearchField = 'all' | 'name' | 'challan' | 'customerCode' | 'amount';

const SEARCH_FIELDS: Array<{ value: SearchField; label: string; placeholder: string }> = [
  { value: 'all', label: 'All', placeholder: 'Name or challan no.' },
  { value: 'name', label: 'Name', placeholder: 'Customer name' },
  { value: 'challan', label: 'Challan', placeholder: 'e.g. NL02-9 or 9' },
  { value: 'customerCode', label: 'Customer ID', placeholder: 'e.g. NL04-C00007' },
  { value: 'amount', label: 'Price', placeholder: 'Order total ₹' },
];

// Remember the HQ tracking view (store / bucket / search / page) so leaving and
// coming back lands where it was, not on the default "In wash". Per-tab, best-effort.
const VIEW_KEY = 'adminOrdersView';
type SavedView = { storeId: string; bucket: Bucket; field: SearchField; q: string; page: number };
function readView(): Partial<SavedView> {
  try {
    return JSON.parse(sessionStorage.getItem(VIEW_KEY) ?? '{}') as Partial<SavedView>;
  } catch {
    return {};
  }
}

/**
 * HQ order tracking across every store. HQ can advance its own wash steps
 * inline (the StatusControl dropdown is role-gated — HQ only sees HQ-owned
 * moves) and search by name / customer ID / price. Collection, handover and
 * payment stay with the store (see the store-side Orders work queue).
 */
export default function AdminOrdersPage() {
  const saved = useMemo(readView, []);
  const [storeId, setStoreId] = useState<string>(saved.storeId ?? ALL_STORES);
  const [bucket, setBucket] = useState<Bucket>(saved.bucket ?? 'processing');
  const [counts, setCounts] = useState<OrderBucketCounts | null>(null);
  const [searchField, setSearchField] = useState<SearchField>(saved.field ?? 'all');
  const [searchText, setSearchText] = useState(saved.q ?? '');

  const { overview } = useOverview();

  const scopedStoreId = storeId === ALL_STORES ? undefined : storeId;

  const refreshCounts = useCallback(() => {
    void ordersApi.getBucketCounts(scopedStoreId).then(setCounts).catch(() => undefined);
  }, [scopedStoreId]);

  useEffect(() => {
    const controller = new AbortController();
    void ordersApi
      .getBucketCounts(scopedStoreId, controller.signal)
      .then(setCounts)
      .catch(() => undefined);
    return () => controller.abort();
  }, [scopedStoreId]);

  const fixedParams = useMemo<ListOrdersParams>(() => {
    const storeScope = scopedStoreId ? { storeId: scopedStoreId } : {};
    const q = searchText.trim();
    if (q) {
      // Searching keeps the store scope but spans all buckets/statuses.
      const search: ListOrdersParams = { ...storeScope, limit: PAGE_SIZE };
      if (searchField === 'all') search.q = q;
      else if (searchField === 'name') search.customerName = q;
      else if (searchField === 'challan') search.challan = q;
      else if (searchField === 'customerCode') search.customerCode = q;
      else if (searchField === 'amount') search.amount = Number(q) || 0;
      return search;
    }
    return { ...storeScope, ...(bucket === 'all' ? {} : { bucket }), limit: PAGE_SIZE };
  }, [scopedStoreId, bucket, searchField, searchText]);

  const { rows, total, page, setPage, limit, loading, refresh, patchRows } = useOrderReport(fixedParams, saved.page ?? 1);

  // Persist the current view so returning to tracking restores it (best-effort).
  useEffect(() => {
    try {
      sessionStorage.setItem(VIEW_KEY, JSON.stringify({ storeId, bucket, field: searchField, q: searchText, page }));
    } catch {
      /* private mode / storage disabled — just don't remember. */
    }
  }, [storeId, bucket, searchField, searchText, page]);

  const bucketOptions: Array<{ value: Bucket; label: string }> = [
    { value: 'new', label: `New${counts ? ` (${counts.new})` : ''}` },
    { value: 'processing', label: `In wash${counts ? ` (${counts.processing})` : ''}` },
    { value: 'ready', label: `Ready / pickup${counts ? ` (${counts.ready})` : ''}` },
    { value: 'delivered', label: `Delivered${counts ? ` (${counts.delivered})` : ''}` },
    { value: 'onHold', label: `On hold${counts ? ` (${counts.onHold})` : ''}` },
    { value: 'all', label: `All${counts ? ` (${counts.all})` : ''}` },
  ];

  return (
    <div>
      <h1 className="mb-1 text-2xl">Plant &amp; order tracking</h1>
      <p className="mb-6 text-sm text-ink/60">
        Every store's orders. Search by name / customer ID / price, and run the wash stages
        (receive, process, QC, dispatch) inline or by opening an order. Collection, handover and
        payments stay with the store.
      </p>

      <Card className="mb-4">
        <label className="mb-1 block text-sm font-medium text-ink">Store</label>
        <select
          value={storeId}
          onChange={(e) => {
            setPage(1);
            setStoreId(e.target.value);
          }}
          className="w-full max-w-sm rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        >
          <option value={ALL_STORES}>All stores</option>
          {overview?.stores.map((s) => (
            <option key={s.storeId} value={s.storeId}>
              {s.storeName} · {s.storeCode}
            </option>
          ))}
        </select>

        {counts && counts.unpaid > 0 ? (
          <p className="mt-3 text-sm">
            <span className="font-medium text-rust">{counts.unpaid}</span>
            <span className="text-ink/70"> delivered order(s) still have a balance due.</span>
          </p>
        ) : null}
      </Card>

      {/* Search by customer name, customer ID, or order price (keeps the store scope). */}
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
            options={bucketOptions}
            value={bucket}
            onChange={(next) => {
              setPage(1);
              setBucket(next);
            }}
          />
        </div>
      ) : null}

      {loading ? (
        <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
      ) : (
        <>
          <AdminOrderTable
            rows={rows}
            showStore={storeId === ALL_STORES}
            onStatusChanged={(ids, status) => {
              patchRows(ids, { status });
              void refresh({ silent: true });
              refreshCounts();
            }}
          />
          <Pagination page={page} limit={limit} total={total} onPageChange={setPage} noun="orders" />
        </>
      )}
    </div>
  );
}
