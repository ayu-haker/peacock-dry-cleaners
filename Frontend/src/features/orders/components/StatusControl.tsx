import { useState } from 'react';
import { COUNT_STEPS, ORDER_STATUS_LABELS, nextStatusesFor, type OrderStatus } from '../../../lib/constants';
import { extractErrorMessage } from '../../../lib/apiError';
import { useAuth } from '../../../hooks/useAuth';
import * as ordersApi from '../../../api/orders';

interface StatusControlProps {
  orderId: string;
  status: OrderStatus;
  onChanged: (newStatus: OrderStatus) => void;
  /** 'select' = compact dropdown (queue rows); 'buttons' = one button per next step (order detail). */
  variant?: 'select' | 'buttons';
  /** Garment count — prefills the handshake count at a count step. */
  expectedCount?: number;
}

export function StatusControl({ orderId, status, onChanged, variant = 'select', expectedCount }: StatusControlProps) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // When a count step is chosen, collect the piece count before sending.
  const [pending, setPending] = useState<OrderStatus | null>(null);
  const [count, setCount] = useState('');
  const [note, setNote] = useState('');

  const nextStatuses = nextStatusesFor(status, user?.role);

  async function commit(to: OrderStatus, opts?: { count?: number; note?: string }) {
    setError(null);
    setBusy(true);
    try {
      const updated = await ordersApi.advanceStatus(orderId, to, opts);
      setPending(null);
      setCount('');
      setNote('');
      onChanged(updated.status);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function choose(to: OrderStatus) {
    if (to === 'CANCELLED' && !window.confirm('Cancel this order? This cannot be undone.')) return;
    if (COUNT_STEPS.includes(to)) {
      setPending(to);
      setCount(expectedCount != null ? String(expectedCount) : '');
      setNote('');
      return;
    }
    void commit(to);
  }

  if (nextStatuses.length === 0) {
    return <span className="text-xs text-ink/40">No further action for you</span>;
  }

  // Count-step confirmation panel (shared by both variants).
  if (pending) {
    return (
      <div className="rounded-md bg-ink/[0.03] p-3 ring-1 ring-ink/10">
        <p className="mb-2 text-sm font-medium text-ink">{ORDER_STATUS_LABELS[pending]} — how many pieces?</p>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min="0"
            value={count}
            onChange={(e) => setCount(e.target.value)}
            className="w-20 rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          />
          {expectedCount != null ? <span className="text-xs text-ink/50">of {expectedCount}</span> : null}
          <input
            placeholder="Note (optional)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="flex-1 rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          />
        </div>
        <div className="mt-2 flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void commit(pending, { count: count ? Number(count) : undefined, note: note || undefined })}
            className="btn-primary px-3 py-1.5 text-sm"
          >
            {busy ? 'Saving…' : 'Confirm'}
          </button>
          <button type="button" onClick={() => setPending(null)} className="rounded px-3 py-1.5 text-sm font-medium text-ink/70 hover:bg-ink/5">
            Cancel
          </button>
        </div>
        {error ? <p className="text-error mt-2 text-sm">{error}</p> : null}
      </div>
    );
  }

  if (variant === 'buttons') {
    return (
      <div>
        <div className="flex flex-wrap gap-2">
          {nextStatuses.map((to) => (
            <button
              key={to}
              type="button"
              disabled={busy}
              onClick={() => choose(to)}
              className={
                'rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 ' +
                (to === 'CANCELLED' ? 'bg-rust text-cream hover:opacity-90' : 'bg-pine text-cream hover:opacity-90')
              }
            >
              {to === 'CANCELLED' || to === 'IN_PROCESS' || to === 'ON_HOLD'
                ? ORDER_STATUS_LABELS[to]
                : `Mark ${ORDER_STATUS_LABELS[to]}`}
            </button>
          ))}
        </div>
        {error ? <p className="text-error mt-2 text-sm">{error}</p> : null}
      </div>
    );
  }

  return (
    <div>
      <select
        value=""
        disabled={busy}
        onChange={(e) => {
          const to = e.target.value as OrderStatus;
          if (to) choose(to);
        }}
        className="rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine disabled:opacity-50"
      >
        <option value="">Move to…</option>
        {nextStatuses.map((to) => (
          <option key={to} value={to}>
            {ORDER_STATUS_LABELS[to]}
          </option>
        ))}
      </select>
      {error ? <p className="text-error mt-1 text-xs">{error}</p> : null}
    </div>
  );
}
