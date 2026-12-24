import { useState } from 'react';
import { Card } from '../../../components/Card';
import { useAuth } from '../../../hooks/useAuth';
import { useAddons } from '../../orders/hooks/useAddons';
import { formatPaiseAsInr } from '../../../lib/money';
import { extractErrorMessage } from '../../../lib/apiError';
import type { Addon } from '../../../api/addons';

/** rupees string -> integer paise. */
function toPaise(rupees: string): number {
  const n = Number(rupees);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

/**
 * Add-on catalog management, lives on the Price List page so HQ has a home to
 * DEFINE shared add-ons (it never opens the store's order cart). Scope follows
 * the role server-side: super_admin writes global (all stores), store_manager
 * writes their own. Add-ons are service-agnostic — offered on every order,
 * including Steam Iron.
 */
export function AddonsManager() {
  const { user } = useAuth();
  const { addons, loading, create, remove } = useAddons();
  const canManage = user?.role === 'super_admin' || user?.role === 'store_manager';

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const globals = addons.filter((a) => a.scope === 'global');
  const mine = addons.filter((a) => a.scope === 'store');

  async function add() {
    const n = name.trim();
    const p = toPaise(price);
    if (!n || p <= 0) {
      setErr('Enter a name and a price.');
      return;
    }
    setErr(null);
    setSaving(true);
    try {
      await create(n, p);
      setName('');
      setPrice('');
    } catch (e) {
      setErr(extractErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function canRemove(scope: Addon['scope']): boolean {
    return user?.role === 'super_admin' || (user?.role === 'store_manager' && scope === 'store');
  }

  function renderList(list: Addon[], heading: string) {
    if (list.length === 0) return null;
    return (
      <div className="mt-3">
        <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-ink/50">{heading}</p>
        <ul className="divide-y divide-ink/5 rounded-md ring-1 ring-ink/10">
          {list.map((a) => (
            <li key={a._id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="truncate text-ink">{a.name}</span>
              <span className="flex items-center gap-3">
                <span className="font-medium text-ink/80">{formatPaiseAsInr(a.pricePaise)}</span>
                {canRemove(a.scope) ? (
                  <button
                    type="button"
                    onClick={() => void remove(a._id).catch((e) => setErr(extractErrorMessage(e)))}
                    aria-label={`Delete ${a.name}`}
                    className="text-error hover:underline"
                  >
                    Delete
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <Card className="mb-6">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-medium text-ink">Add-ons</h2>
        <span className="text-xs text-ink/50">
          {user?.role === 'super_admin' ? 'Shared with every store' : 'Your store'}
        </span>
      </div>
      <p className="mb-3 text-sm text-ink/60">
        Extra charges a counter can add to any order — stain removal, a defect/colour-bleed warning,
        express care. Offered on every service, including Steam Iron.
      </p>

      {canManage ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <input
              placeholder="Add-on name (e.g. Stain removal)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-w-[12rem] flex-1 rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
            />
            <div className="flex items-center rounded-md border border-ink/20 bg-cream focus-within:border-pine focus-within:ring-1 focus-within:ring-pine">
              <span className="pl-2 text-sm text-ink/50">₹</span>
              <input
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-24 bg-transparent px-2 py-2 text-right text-sm text-ink focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void add()}
              disabled={saving}
              className="btn-primary px-4 py-2 text-sm disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Add'}
            </button>
          </div>
          {err ? <p className="mt-2 text-sm text-rust">{err}</p> : null}
        </>
      ) : null}

      {loading ? (
        <p className="mt-3 text-sm text-ink/50">Loading…</p>
      ) : addons.length === 0 ? (
        <p className="mt-3 text-sm text-ink/40">No add-ons yet.</p>
      ) : (
        <>
          {renderList(globals, user?.role === 'super_admin' ? 'Shared add-ons' : 'From HQ')}
          {renderList(mine, 'Your store')}
        </>
      )}
    </Card>
  );
}
