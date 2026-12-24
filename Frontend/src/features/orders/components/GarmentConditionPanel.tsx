import { useState } from 'react';
import { Card } from '../../../components/Card';
import { Badge } from '../../../components/Badge';
import { extractErrorMessage } from '../../../lib/apiError';
import * as ordersApi from '../../../api/orders';
import type { GarmentCondition, OrderLine } from '../../../api/orders';

interface GarmentConditionPanelProps {
  orderId: string;
  garments: OrderLine[];
  onChanged: () => void;
}

/**
 * The missing/damaged half of the handshake (AGENTS.md §5): select the pieces
 * that didn't come back clean and flag them, with a note. Collapsed by default
 * so it stays out of the way until there's a problem.
 */
export function GarmentConditionPanel({ orderId, garments, onChanged }: GarmentConditionPanelProps) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const flaggedCount = garments.filter((g) => g.condition && g.condition !== 'ok').length;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function apply(condition: GarmentCondition) {
    if (selected.size === 0) {
      setError('Select at least one garment.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await ordersApi.markGarmentCondition(orderId, [...selected], condition, note || undefined);
      setSelected(new Set());
      setNote('');
      onChanged();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function toneFor(c: GarmentCondition | undefined) {
    return c === 'missing' || c === 'damaged' ? 'error' : 'pine';
  }

  return (
    <Card>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between text-left">
        <h2 className="font-display text-base font-medium text-ink">
          Missing / damaged
          {flaggedCount > 0 ? <span className="ml-2 text-sm font-normal text-rust">{flaggedCount} flagged</span> : null}
        </h2>
        <span className="text-sm text-ink/50">{open ? 'Hide' : 'Report an issue'}</span>
      </button>

      {open ? (
        <div className="mt-3">
          <ul className="mb-3 space-y-1.5">
            {garments.map((g) => (
              <li key={g._id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.has(g._id)}
                  onChange={() => toggle(g._id)}
                  className="h-4 w-4 accent-pine"
                  id={`g-${g._id}`}
                />
                <label htmlFor={`g-${g._id}`} className="flex-1 text-ink">
                  <span className="text-ink/50">{g.garmentSeq}.</span> {g.description}
                </label>
                {g.condition && g.condition !== 'ok' ? (
                  <Badge tone={toneFor(g.condition)}>
                    {g.condition}
                    {g.conditionNote ? ` · ${g.conditionNote}` : ''}
                  </Badge>
                ) : null}
              </li>
            ))}
          </ul>

          <input
            placeholder="Note (e.g. lost in transit, stained)"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mb-2 w-full rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void apply('missing')} className="rounded-md bg-rust px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50">
              Mark missing
            </button>
            <button type="button" disabled={busy} onClick={() => void apply('damaged')} className="rounded-md bg-rust px-3 py-1.5 text-sm font-medium text-cream hover:opacity-90 disabled:opacity-50">
              Mark damaged
            </button>
            <button type="button" disabled={busy} onClick={() => void apply('ok')} className="rounded-md bg-ink/5 px-3 py-1.5 text-sm font-medium text-ink hover:bg-ink/10 disabled:opacity-50">
              Clear to OK
            </button>
          </div>
          {error ? <p className="text-error mt-2 text-sm">{error}</p> : null}
        </div>
      ) : null}
    </Card>
  );
}
