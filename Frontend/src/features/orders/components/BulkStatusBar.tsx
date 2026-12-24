import { useMemo, useState } from 'react';
import { useAuth } from '../../../hooks/useAuth';
import { bulkAdvanceStatus } from '../../../api/orders';
import { ORDER_STATUS_LABELS, nextStatusesFor, type OrderStatus } from '../../../lib/constants';
import { extractErrorMessage } from '../../../lib/apiError';
import type { OrderReportRow } from '../../../api/orders';

interface BulkStatusBarProps {
  selectedRows: OrderReportRow[];
  /** Optimistically mark the moved orders; parent patches rows + silent-refreshes. */
  onApplied: (ids: string[], toStatus: OrderStatus) => void;
  onClear: () => void;
}

/**
 * Batch status mover shown when rows are selected. It only offers moves valid
 * for EVERY selected order (role-aware intersection), so you can't push an
 * order through a step it isn't ready for; the server re-checks each one and
 * partial success is reported back.
 */
export function BulkStatusBar({ selectedRows, onApplied, onClear }: BulkStatusBarProps) {
  const { user } = useAuth();
  const [target, setTarget] = useState<OrderStatus | ''>('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Union of every forward step available to ANY selected order (role-aware).
  // The server applies the chosen move only to the orders it's valid for and
  // skips the rest — so a mixed selection (some already further along) still
  // works: pick "In Process" and only the ones ready for it move.
  const options = useMemo<OrderStatus[]>(() => {
    const set = new Set<OrderStatus>();
    for (const r of selectedRows) nextStatusesFor(r.status, user?.role).forEach((s) => set.add(s));
    return [...set];
  }, [selectedRows, user?.role]);

  /** How many selected orders can actually take the chosen move. */
  const applicableCount = useMemo(() => {
    if (!target) return 0;
    return selectedRows.filter((r) => nextStatusesFor(r.status, user?.role).includes(target)).length;
  }, [selectedRows, target, user?.role]);

  const effectiveTarget = target && options.includes(target) ? target : '';

  async function apply() {
    if (!effectiveTarget) return;
    const ids = selectedRows.map((r) => r._id);
    const label = ORDER_STATUS_LABELS[effectiveTarget];
    setBusy(true);
    setMsg(null);
    try {
      const res = await bulkAdvanceStatus(ids, effectiveTarget);
      if (res.updated.length > 0) onApplied(res.updated, effectiveTarget);
      setMsg(
        res.failed.length === 0
          ? `${res.updated.length} moved to ${label}.`
          : `${res.updated.length} moved to ${label} · ${res.failed.length} skipped.`,
      );
      setTarget('');
    } catch (e) {
      setMsg(extractErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-pine/5 px-3 py-2 ring-1 ring-pine/20">
      <span className="text-sm font-medium text-ink">{selectedRows.length} selected</span>
      <select
        value={effectiveTarget}
        disabled={busy || options.length === 0}
        onChange={(e) => setTarget(e.target.value as OrderStatus)}
        className="rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine disabled:opacity-50"
      >
        <option value="">{options.length === 0 ? 'No next step' : 'Move selected to…'}</option>
        {options.map((s) => (
          <option key={s} value={s}>
            {ORDER_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => void apply()}
        disabled={busy || !effectiveTarget || applicableCount === 0}
        className="btn-primary px-3 py-1.5 text-sm disabled:opacity-50"
      >
        {busy ? 'Applying…' : effectiveTarget && applicableCount < selectedRows.length ? `Apply to ${applicableCount}` : 'Apply'}
      </button>
      <button type="button" onClick={onClear} className="text-sm font-medium text-ink/70 hover:underline">
        Clear
      </button>
      {msg ? <span className="text-xs text-ink/70">{msg}</span> : null}
    </div>
  );
}
