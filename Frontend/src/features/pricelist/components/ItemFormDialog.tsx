import { useState, type FormEvent } from 'react';
import { Modal } from '../../../components/Modal';
import { TextField } from '../../../components/TextField';
import { extractErrorMessage } from '../../../lib/apiError';
import type { PriceListItem, PriceListItemInput, PricingMode } from '../../../api/pricelist';

interface ItemFormDialogProps {
  /** Present = editing that item; absent = creating a new one. */
  initial?: PriceListItem;
  defaultSacCode: string;
  onClose: () => void;
  onSubmit: (input: PriceListItemInput) => Promise<void>;
}

interface VariantRow {
  label: string;
  price: string;
}

function initialVariants(initial?: PriceListItem): VariantRow[] {
  if (initial && initial.pricingMode === 'per_piece' && initial.variants.length > 0) {
    return initial.variants.map((v) => ({ label: v.label, price: String(v.pricePaise / 100) }));
  }
  return [{ label: 'Standard', price: '' }];
}

export function ItemFormDialog({ initial, defaultSacCode, onClose, onSubmit }: ItemFormDialogProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [mode, setMode] = useState<PricingMode>(initial?.pricingMode ?? 'per_piece');
  const [variants, setVariants] = useState<VariantRow[]>(initialVariants(initial));
  // One row per physical piece; the row text is the piece's name (blank = unnamed).
  // Row count = pieces per item, so a "3 Pc Suit" is three named rows.
  const [pieces, setPieces] = useState<string[]>(() => {
    const labels = initial?.pieceLabels ?? [];
    const count = Math.max(1, initial?.pieceCount ?? 1);
    return Array.from({ length: count }, (_, i) => labels[i] ?? '');
  });
  const [ratePerKg, setRatePerKg] = useState(initial?.ratePerKg != null ? String(initial.ratePerKg / 100) : '');
  const [minKg, setMinKg] = useState(initial?.minKg != null ? String(initial.minKg) : '');
  const [sacCode, setSacCode] = useState(initial?.sacCode ?? defaultSacCode);
  const [gstRate, setGstRate] = useState(String(initial?.gstRate ?? 0));
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setVariant(i: number, patch: Partial<VariantRow>) {
    setVariants((rows) => rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }
  function addVariant() {
    setVariants((rows) => [...rows, { label: '', price: '' }]);
  }
  function removeVariant(i: number) {
    setVariants((rows) => (rows.length <= 1 ? rows : rows.filter((_, idx) => idx !== i)));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const gstNumber = Number(gstRate);
    const base = { name, sacCode, gstRate: gstNumber };

    let input: PriceListItemInput;
    if (mode === 'per_kg') {
      const rate = Number(ratePerKg);
      if (!Number.isFinite(rate) || rate <= 0) {
        setError('Enter a per-kg rate greater than 0.');
        return;
      }
      input = { ...base, pricingMode: 'per_kg', ratePerKg: rate, minKg: minKg ? Number(minKg) : undefined };
    } else {
      const parsed = variants.map((v) => ({ label: v.label.trim(), price: Number(v.price) }));
      if (parsed.some((v) => !v.label)) {
        setError('Every size needs a name (e.g. Small).');
        return;
      }
      if (parsed.some((v) => !Number.isFinite(v.price) || v.price <= 0)) {
        setError('Every size needs a price greater than 0.');
        return;
      }
      const labels = pieces.map((p) => p.trim());
      input = {
        ...base,
        pricingMode: 'per_piece',
        variants: parsed,
        pieceCount: Math.max(1, labels.length),
        pieceLabels: labels,
      };
    }

    setSubmitting(true);
    try {
      await onSubmit(input);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const modeBtn = (value: PricingMode, label: string) => (
    <button
      type="button"
      onClick={() => setMode(value)}
      className={`flex-1 rounded-md border px-3 py-2 text-sm font-medium ${
        mode === value ? 'border-pine bg-pine text-cream' : 'border-ink/20 bg-cream text-ink/70 hover:border-pine/50'
      }`}
    >
      {label}
    </button>
  );

  return (
    <Modal title={initial ? 'Edit item' : 'Add item'} onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <TextField label="Item name" value={name} onChange={setName} required />

        <div>
          <label className="mb-1 block text-sm font-medium text-ink">How is it charged?</label>
          <div className="flex gap-2">
            {modeBtn('per_piece', 'Per piece (sizes)')}
            {modeBtn('per_kg', 'By weight (per kg)')}
          </div>
        </div>

        {mode === 'per_kg' ? (
          <div className="grid grid-cols-2 gap-4">
            <TextField label="Rate per kg (₹)" type="number" value={ratePerKg} onChange={setRatePerKg} required />
            <TextField label="Min load (kg, optional)" type="number" value={minKg} onChange={setMinKg} />
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-sm font-medium text-ink">Sizes & prices</label>
            <p className="mb-2 text-xs text-ink/50">
              One row per size. For a single-price item keep one row named “Standard”.
            </p>
            <div className="space-y-2">
              {variants.map((v, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input
                    placeholder="Size (e.g. Small)"
                    value={v.label}
                    onChange={(e) => setVariant(i, { label: e.target.value })}
                    className="flex-1 rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
                  />
                  <input
                    placeholder="₹"
                    type="number"
                    value={v.price}
                    onChange={(e) => setVariant(i, { price: e.target.value })}
                    className="w-24 rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
                  />
                  <button
                    type="button"
                    onClick={() => removeVariant(i)}
                    disabled={variants.length <= 1}
                    aria-label="Remove size"
                    className="px-2 text-lg text-ink/40 hover:text-error disabled:opacity-30"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={addVariant}
              className="mt-2 text-sm font-medium text-pine hover:underline"
            >
              + Add size
            </button>

            <div className="mt-4">
              <label className="mb-1 block text-sm font-medium text-ink">Pieces per item</label>
              <p className="mb-2 text-xs text-ink/50">
                How many physical garments is one of these, and what are they? A “3 Pc Suit” is 3 — name
                them (e.g. Choli, Lehanga, Dupatta) and each gets its own tag + shows on the bill. Leave a
                single blank row for an ordinary one-piece item.
              </p>
              <div className="space-y-2">
                {pieces.map((p, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-5 text-right text-xs text-ink/40">{i + 1}.</span>
                    <input
                      placeholder={`Piece ${i + 1} name (e.g. Choli)`}
                      value={p}
                      onChange={(e) => setPieces((rows) => rows.map((r, idx) => (idx === i ? e.target.value : r)))}
                      className="flex-1 rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
                    />
                    <button
                      type="button"
                      onClick={() => setPieces((rows) => (rows.length <= 1 ? rows : rows.filter((_, idx) => idx !== i)))}
                      disabled={pieces.length <= 1}
                      aria-label="Remove piece"
                      className="px-2 text-lg text-ink/40 hover:text-error disabled:opacity-30"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPieces((rows) => (rows.length >= 50 ? rows : [...rows, '']))}
                className="mt-2 text-sm font-medium text-pine hover:underline"
              >
                + Add piece
              </button>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowAdvanced((s) => !s)}
          className="text-xs font-medium text-ink/50 underline decoration-dotted underline-offset-2 hover:text-ink/70"
        >
          {showAdvanced ? 'Hide' : 'Show'} GST / SAC (advanced)
        </button>

        {showAdvanced ? (
          <div className="grid grid-cols-2 gap-4">
            <TextField label="SAC code" value={sacCode} onChange={setSacCode} />
            <TextField label="GST rate (%)" type="number" value={gstRate} onChange={setGstRate} />
          </div>
        ) : null}

        {error ? <p className="text-error text-sm">{error}</p> : null}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded px-3 py-1.5 text-sm font-medium text-ink/70 hover:bg-ink/5"
          >
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="btn-primary">
            {submitting ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
