import { useState } from 'react';
import { Card } from '../../../components/Card';
import { AddonsSection } from './AddonsSection';
import { formatPaiseAsInr } from '../../../lib/money';
import { extractErrorMessage } from '../../../lib/apiError';
import type { AddonLine, CartLine, GarmentRow, KgCartLine, PieceCartLine } from '../hooks/useOrderBuilder';

/** Minimum chargeable weight for per-kg laundry (there is no 3 kg minimum). */
const MIN_KG = 0.5;

/** Quick-add chips for the per-kg garment manifest; any other name can be typed. */
const COMMON_GARMENTS = [
  'Shirt', 'T-Shirt', 'Pant', 'Trouser', 'Jeans', 'Kurta', 'Saree', 'Dupatta',
  'Dress', 'Bedsheet', 'Towel', 'Blanket', 'Pillow Cover', 'Socks',
];

interface OrderCartProps {
  cart: CartLine[];
  subtotal: number;
  totalPieces: number;
  onSetPieceQty: (key: string, qty: number) => void;
  onSetWeight: (key: string, weightKg: number) => void;
  onSetGarments: (key: string, garments: GarmentRow[]) => void;
  onRemove: (key: string) => void;
  addons: AddonLine[];
  onAddAddon: (preset?: { name?: string; pricePaise?: number }) => void;
  onUpdateAddon: (key: string, patch: Partial<Omit<AddonLine, 'key'>>) => void;
  onRemoveAddon: (key: string) => void;
  /** Distinct garments in the cart — the "For" options when tagging an add-on. */
  garmentOptions: string[];
  validate: () => string | null;
  /** Pre-fill the discount from the customer's standing discount, or an order being edited. */
  defaultDiscountPct?: number;
  /** Edit mode: pre-fill reason + delivery date, hide advance, relabel the button. */
  editing?: boolean;
  defaultDiscountReason?: string;
  initialReadyDate?: string;
  onConfirm: (opts: {
    discountPct?: number;
    discountReason?: string;
    advanceAmount?: number;
    advanceMethod?: 'cash' | 'upi';
    expectedReadyAt?: string;
    notes?: string;
  }) => Promise<void>;
}

/** Local yyyy-mm-dd (not UTC — so "today" is correct in IST). */
function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Default delivery date: 4 days out. */
function defaultReadyDate(): string {
  return localDate(4);
}

/**
 * Quantity control: − / + for small nudges, plus a type-in field so a store can
 * enter "20" directly instead of tapping + twenty times. While the field is
 * focused we keep the raw keystrokes in `draft` (so a transient empty value
 * doesn't collapse the line); on blur we coerce back to a valid number.
 */
function Stepper({
  value,
  onChange,
  label,
  min = 1,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  min?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? String(value);
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        className="h-6 w-6 shrink-0 rounded bg-ink/5 text-ink hover:bg-ink/10"
        aria-label={`Decrease ${label}`}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        value={shown}
        aria-label={`${label} quantity`}
        onFocus={(e) => {
          setDraft(String(value));
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          const n = Math.floor(Number(raw));
          if (raw.trim() !== '' && Number.isFinite(n) && n >= min) onChange(n);
        }}
        onBlur={(e) => {
          const raw = e.target.value.trim();
          const n = Math.floor(Number(raw));
          onChange(raw === '' || !Number.isFinite(n) ? min : Math.max(0, n));
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        className="w-12 rounded border border-ink/20 bg-cream px-1 py-0.5 text-center text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        className="h-6 w-6 shrink-0 rounded bg-ink/5 text-ink hover:bg-ink/10"
        aria-label={`Increase ${label}`}
      >
        +
      </button>
    </div>
  );
}

function PieceRow({ line, onSetQty, onRemove }: { line: PieceCartLine; onSetQty: (key: string, qty: number) => void; onRemove: (key: string) => void }) {
  return (
    <li className="flex items-center justify-between gap-2 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">
          {line.name}
          {line.variantLabel ? <span className="text-ink/50"> · {line.variantLabel}</span> : null}
        </p>
        <p className="text-ink/60">{formatPaiseAsInr(line.unitPrice)} each</p>
      </div>
      <Stepper value={line.qty} onChange={(n) => onSetQty(line.key, n)} label={line.name} />
      <span className="w-16 text-right text-ink/80">{formatPaiseAsInr(line.unitPrice * line.qty)}</span>
      <button type="button" onClick={() => onRemove(line.key)} aria-label={`Remove ${line.name}`} className="text-error px-1">
        ✕
      </button>
    </li>
  );
}

function KgRow({
  line,
  onSetWeight,
  onSetGarments,
  onRemove,
}: {
  line: KgCartLine;
  onSetWeight: (key: string, kg: number) => void;
  onSetGarments: (key: string, garments: GarmentRow[]) => void;
  onRemove: (key: string) => void;
}) {
  const [custom, setCustom] = useState('');
  const pieces = line.garments.reduce((n, g) => n + g.qty, 0);
  const charge = Math.round(line.weightKg * line.ratePerKg);

  function addGarment(typeName: string) {
    const name = typeName.trim();
    if (!name) return;
    const existing = line.garments.find((g) => g.typeName.toLowerCase() === name.toLowerCase());
    if (existing) {
      onSetGarments(line.key, line.garments.map((g) => (g === existing ? { ...g, qty: g.qty + 1 } : g)));
    } else {
      onSetGarments(line.key, [...line.garments, { typeName: name, qty: 1 }]);
    }
  }
  function setGarmentQty(i: number, qty: number) {
    if (qty <= 0) {
      onSetGarments(line.key, line.garments.filter((_, idx) => idx !== i));
      return;
    }
    onSetGarments(line.key, line.garments.map((g, idx) => (idx === i ? { ...g, qty } : g)));
  }

  return (
    <li className="rounded-lg bg-ink/[0.03] p-3 text-sm ring-1 ring-ink/10">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">
            {line.name} <span className="rounded bg-pine/10 px-1 text-xs font-medium text-pine">by weight</span>
          </p>
          <p className="text-ink/60">{formatPaiseAsInr(line.ratePerKg)} / kg</p>
        </div>
        <button type="button" onClick={() => onRemove(line.key)} aria-label={`Remove ${line.name}`} className="text-error px-1">
          ✕
        </button>
      </div>

      <div className="mb-2 flex items-center gap-2">
        <label className="text-xs font-medium text-ink/70">Weight</label>
        <input
          type="number"
          step="0.1"
          min={MIN_KG}
          value={line.weightKg || ''}
          onChange={(e) => onSetWeight(line.key, Number(e.target.value))}
          className="w-24 rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
        <span className="text-xs text-ink/50">kg</span>
        <span className="ml-auto font-medium text-ink">{formatPaiseAsInr(charge)}</span>
      </div>
      {line.weightKg > 0 && line.weightKg < MIN_KG ? (
        <p className="mb-2 text-xs text-rust">Minimum weight is {MIN_KG} kg.</p>
      ) : null}

      <p className="mb-1 text-xs font-medium text-ink/70">Garments ({pieces}) — each gets a barcode tag</p>
      {line.garments.length > 0 ? (
        <ul className="mb-2 space-y-1">
          {line.garments.map((g, i) => (
            <li key={`${g.typeName}-${i}`} className="flex items-center justify-between gap-2">
              <span className="truncate text-ink">{g.typeName}</span>
              <Stepper value={g.qty} onChange={(n) => setGarmentQty(i, n)} label={g.typeName} />
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-1">
        {COMMON_GARMENTS.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => addGarment(name)}
            className="rounded-full border border-ink/15 px-2 py-0.5 text-xs text-ink/70 hover:border-pine hover:text-pine"
          >
            + {name}
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          placeholder="Other garment…"
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              addGarment(custom);
              setCustom('');
            }
          }}
          className="flex-1 rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
        <button
          type="button"
          onClick={() => {
            addGarment(custom);
            setCustom('');
          }}
          className="rounded-md bg-ink/5 px-2.5 py-1 text-sm font-medium text-ink hover:bg-ink/10"
        >
          Add
        </button>
      </div>
    </li>
  );
}

export function OrderCart({
  cart,
  subtotal,
  totalPieces,
  onSetPieceQty,
  onSetWeight,
  onSetGarments,
  onRemove,
  addons,
  onAddAddon,
  onUpdateAddon,
  onRemoveAddon,
  garmentOptions,
  validate,
  defaultDiscountPct = 0,
  editing = false,
  defaultDiscountReason = '',
  initialReadyDate,
  onConfirm,
}: OrderCartProps) {
  const [discountPct, setDiscountPct] = useState(defaultDiscountPct ? String(defaultDiscountPct) : '');
  const [discountReason, setDiscountReason] = useState(defaultDiscountReason);
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [advanceMethod, setAdvanceMethod] = useState<'cash' | 'upi'>('cash');
  const [readyDate, setReadyDate] = useState(initialReadyDate ?? defaultReadyDate());
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pct = Math.max(0, Math.min(100, Number(discountPct) || 0));
  const discountPaise = Math.round((subtotal * pct) / 100);
  const netTotal = subtotal - discountPaise;

  async function handleConfirm() {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    if (pct > 0 && !discountReason.trim()) {
      setError('A discount needs a reason.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onConfirm({
        discountPct: pct > 0 ? pct : undefined,
        discountReason: pct > 0 ? discountReason.trim() : undefined,
        advanceAmount: advanceAmount ? Number(advanceAmount) : undefined,
        advanceMethod,
        expectedReadyAt: readyDate ? new Date(readyDate).toISOString() : undefined,
        notes: notes || undefined,
      });
    } catch (err) {
      // Surface the server's specific reason (e.g. the discount cap message).
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="lg:sticky lg:top-4">
      <h2 className="mb-3 font-display text-lg font-medium text-ink">Order summary</h2>

      {cart.length === 0 ? (
        <p className="text-sm text-ink/50">Tap items on the left to add them.</p>
      ) : (
        <ul className="mb-4 space-y-3">
          {cart.map((line) =>
            line.kind === 'piece' ? (
              <PieceRow key={line.key} line={line} onSetQty={onSetPieceQty} onRemove={onRemove} />
            ) : (
              <KgRow
                key={line.key}
                line={line}
                onSetWeight={onSetWeight}
                onSetGarments={onSetGarments}
                onRemove={onRemove}
              />
            ),
          )}
        </ul>
      )}

      <AddonsSection
        lines={addons}
        onAdd={onAddAddon}
        onUpdate={onUpdateAddon}
        onRemove={onRemoveAddon}
        garmentOptions={garmentOptions}
      />

      <div className="mb-3 border-t border-ink/10 pt-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-ink/70">{totalPieces} pcs · Subtotal</span>
          <span className="text-ink">{formatPaiseAsInr(subtotal)}</span>
        </div>

        <div className="mt-2 flex items-center gap-2">
          <label className="text-xs font-medium text-ink/70">Discount</label>
          <input
            type="number"
            min="0"
            max="100"
            value={discountPct}
            onChange={(e) => setDiscountPct(e.target.value)}
            className="w-16 rounded-md border border-ink/20 bg-cream px-2 py-1 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          />
          <span className="text-xs text-ink/50">%</span>
          {pct > 0 ? <span className="ml-auto text-ink/70">− {formatPaiseAsInr(discountPaise)}</span> : null}
        </div>
        {pct > 0 ? (
          <input
            placeholder="Reason for discount (required)"
            value={discountReason}
            onChange={(e) => setDiscountReason(e.target.value)}
            className="mt-2 w-full rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
          />
        ) : null}

        <div className="mt-3 flex items-center justify-between border-t border-ink/10 pt-2">
          <span className="font-medium text-ink">Total</span>
          <span className="font-display text-lg font-medium text-pine">{formatPaiseAsInr(netTotal)}</span>
        </div>
      </div>

      <div className="mb-4">
        <label className="mb-1 block text-xs font-medium text-ink/70">Delivery date</label>
        <input
          type="date"
          value={readyDate}
          min={localDate(0)}
          onChange={(e) => setReadyDate(e.target.value)}
          className="w-full rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
      </div>

      {/* Advance is collected at booking only; when editing, money is handled on the receipt. */}
      {editing ? null : (
        <div className="mb-4 grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-ink/70">Advance (₹)</label>
            <input
              type="number"
              value={advanceAmount}
              onChange={(e) => setAdvanceAmount(e.target.value)}
              className="w-full rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-ink/70">Method</label>
            <select
              value={advanceMethod}
              onChange={(e) => setAdvanceMethod(e.target.value as 'cash' | 'upi')}
              className="w-full rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
            >
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
            </select>
          </div>
        </div>
      )}

      <div className="mb-4">
        <label className="mb-1 block text-xs font-medium text-ink/70">Notes</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="w-full rounded-md border border-ink/20 bg-cream px-2.5 py-1.5 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
      </div>

      {error ? <p className="text-error mb-3 text-sm">{error}</p> : null}

      <button
        type="button"
        onClick={() => void handleConfirm()}
        disabled={submitting || cart.length === 0}
        className="btn-primary w-full"
      >
        {submitting ? 'Saving…' : editing ? 'Save changes' : 'Confirm order'}
      </button>
    </Card>
  );
}
