import { useState } from 'react';
import { ORDER_STATUSES, ORDER_STATUS_LABELS, type OrderStatus } from '../../../lib/constants';
import { extractErrorMessage } from '../../../lib/apiError';
import * as ordersApi from '../../../api/orders';

interface CorrectStatusControlProps {
  orderId: string;
  status: OrderStatus;
  onChanged: () => void;
}

/**
 * The audited "undo" for the forward-only flow (AGENTS.md §7): a manager/HQ can
 * set the status to anything with a reason when a mistake was made. Collapsed
 * and understated so it isn't used as the normal path.
 */
export function CorrectStatusControl({ orderId, status, onChanged }: CorrectStatusControlProps) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<OrderStatus>(status);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!reason.trim()) {
      setError('A reason is required.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await ordersApi.correctStatus(orderId, to, reason.trim());
      setOpen(false);
      setReason('');
      onChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 text-xs font-medium text-ink/50 underline decoration-dotted underline-offset-2 hover:text-ink/70"
      >
        Correct status (mistake?)
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-md bg-ink/[0.03] p-3 ring-1 ring-ink/10">
      <p className="mb-2 text-xs font-medium text-ink/70">Correct a wrong status (logged)</p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={to}
          onChange={(e) => setTo(e.target.value as OrderStatus)}
          className="rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        >
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ORDER_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <input
          placeholder="Reason (required)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="min-w-[8rem] flex-1 rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
      </div>
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={busy} onClick={() => void submit()} className="rounded-md bg-rust px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50">
          {busy ? 'Saving…' : 'Apply correction'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded px-3 py-1.5 text-sm font-medium text-ink/70 hover:bg-ink/5">
          Cancel
        </button>
      </div>
      {error ? <p className="text-error mt-2 text-sm">{error}</p> : null}
    </div>
  );
}
