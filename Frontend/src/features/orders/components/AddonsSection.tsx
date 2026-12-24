import { useState } from 'react';
import { useAuth } from '../../../hooks/useAuth';
import { useAddons } from '../hooks/useAddons';
import { formatPaiseAsInr } from '../../../lib/money';
import { extractErrorMessage } from '../../../lib/apiError';
import type { AddonLine } from '../hooks/useOrderBuilder';

interface AddonsSectionProps {
  lines: AddonLine[];
  onAdd: (preset?: { name?: string; pricePaise?: number }) => void;
  onUpdate: (key: string, patch: Partial<Omit<AddonLine, 'key'>>) => void;
  onRemove: (key: string) => void;
  /** Distinct garments in the cart — the "For" options for tagging an add-on to a cloth. */
  garmentOptions: string[];
}

/** rupees string (from a text input) -> integer paise. */
function toPaise(rupees: string): number {
  const n = Number(rupees);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

export function AddonsSection({ lines, onAdd, onUpdate, onRemove, garmentOptions }: AddonsSectionProps) {
  const { user } = useAuth();
  const { addons: catalog, create, remove } = useAddons();
  const canManage = user?.role === 'super_admin' || user?.role === 'store_manager';

  const [managing, setManaging] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function saveCatalogAddon() {
    const name = newName.trim();
    const pricePaise = toPaise(newPrice);
    if (!name || pricePaise <= 0) {
      setErr('Enter a name and a price.');
      return;
    }
    setErr(null);
    setSaving(true);
    try {
      await create(name, pricePaise);
      setNewName('');
      setNewPrice('');
    } catch (e) {
      setErr(extractErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function canRemoveCatalog(scope: 'global' | 'store'): boolean {
    return user?.role === 'super_admin' || (user?.role === 'store_manager' && scope === 'store');
  }

  return (
    <div className="mb-4 border-t border-ink/10 pt-3">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium text-ink">Add-ons</h3>
          <p className="text-xs text-ink/50">Stains, defects, express care — charged extra</p>
        </div>
        {canManage ? (
          <button
            type="button"
            onClick={() => setManaging((m) => !m)}
            className="text-xs font-medium text-pine hover:underline"
          >
            {managing ? 'Done' : 'Manage'}
          </button>
        ) : null}
      </div>

      {/* Quick-add from the catalog (HQ globals + this store's own). */}
      {catalog.length > 0 ? (
        <div className="mb-2 flex flex-wrap gap-1">
          {catalog.map((a) => (
            <button
              key={a._id}
              type="button"
              onClick={() => onAdd({ name: a.name, pricePaise: a.pricePaise })}
              className="rounded-full border border-ink/15 px-2 py-0.5 text-xs text-ink/70 hover:border-pine hover:text-pine"
            >
              + {a.name} · {formatPaiseAsInr(a.pricePaise)}
            </button>
          ))}
        </div>
      ) : null}

      {/* Current add-on lines on this order (editable). Each can be tagged to a garment. */}
      {lines.length > 0 ? (
        <ul className="mb-2 space-y-2">
          {lines.map((line) => (
            <li key={line.key} className="rounded-md bg-ink/[0.03] p-2 ring-1 ring-ink/10">
              <div className="flex items-center gap-1.5">
                <input
                  placeholder="Add-on (e.g. stain removal)"
                  value={line.name}
                  onChange={(e) => onUpdate(line.key, { name: e.target.value })}
                  className="min-w-0 flex-1 rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
                />
                <div className="flex items-center rounded-md border border-ink/20 bg-cream focus-within:border-pine focus-within:ring-1 focus-within:ring-pine">
                  <span className="pl-2 text-xs text-ink/50">₹</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="decimal"
                    placeholder="0"
                    value={line.pricePaise ? String(line.pricePaise / 100) : ''}
                    onChange={(e) => onUpdate(line.key, { pricePaise: toPaise(e.target.value) })}
                    className="w-16 bg-transparent px-1 py-1 text-right text-sm text-ink focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(line.key)}
                  aria-label={`Remove ${line.name || 'add-on'}`}
                  className="text-error px-1"
                >
                  ✕
                </button>
              </div>
              {/* Which cloth is this add-on for? Options come from the cart garments. */}
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="text-xs text-ink/50">For</span>
                <select
                  value={line.forItem ?? ''}
                  onChange={(e) => onUpdate(line.key, { forItem: e.target.value || undefined })}
                  className="min-w-0 flex-1 rounded-md border border-ink/20 bg-cream px-2 py-1 text-xs text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
                >
                  <option value="">Whole order</option>
                  {garmentOptions.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                  {/* Keep a custom/stale value visible even if it's no longer in the cart. */}
                  {line.forItem && !garmentOptions.includes(line.forItem) ? (
                    <option value={line.forItem}>{line.forItem}</option>
                  ) : null}
                </select>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <button
        type="button"
        onClick={() => onAdd()}
        className="rounded-md bg-ink/5 px-2.5 py-1 text-sm font-medium text-ink hover:bg-ink/10"
      >
        + Custom add-on
      </button>

      {/* Role-gated catalog management: build reusable add-ons (HQ = shared, store = own). */}
      {canManage && managing ? (
        <div className="mt-3 rounded-lg bg-ink/[0.03] p-2.5 ring-1 ring-ink/10">
          <p className="mb-1.5 text-xs font-medium text-ink/70">
            {user?.role === 'super_admin' ? 'Shared add-ons (all stores)' : 'My store add-ons'}
          </p>
          <div className="mb-2 flex items-center gap-1.5">
            <input
              placeholder="Name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
            />
            <div className="flex items-center rounded-md border border-ink/20 bg-cream focus-within:border-pine focus-within:ring-1 focus-within:ring-pine">
              <span className="pl-2 text-xs text-ink/50">₹</span>
              <input
                type="number"
                min="0"
                inputMode="decimal"
                placeholder="0"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                className="w-16 bg-transparent px-1 py-1 text-right text-sm text-ink focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              />
            </div>
            <button
              type="button"
              onClick={() => void saveCatalogAddon()}
              disabled={saving}
              className="rounded-md bg-pine px-2.5 py-1 text-sm font-medium text-cream hover:bg-pine/90 disabled:opacity-50"
            >
              {saving ? '…' : 'Save'}
            </button>
          </div>
          {err ? <p className="mb-2 text-xs text-rust">{err}</p> : null}
          {catalog.length > 0 ? (
            <ul className="space-y-1">
              {catalog.map((a) => (
                <li key={a._id} className="flex items-center justify-between gap-2 text-xs text-ink/70">
                  <span className="truncate">
                    {a.name} · {formatPaiseAsInr(a.pricePaise)}
                    <span className="ml-1 rounded bg-ink/10 px-1 text-[10px] text-ink/50">
                      {a.scope === 'global' ? 'HQ' : 'Store'}
                    </span>
                  </span>
                  {canRemoveCatalog(a.scope) ? (
                    <button
                      type="button"
                      onClick={() => void remove(a._id)}
                      aria-label={`Delete ${a.name}`}
                      className="text-error px-1"
                    >
                      ✕
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-ink/40">No saved add-ons yet.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
