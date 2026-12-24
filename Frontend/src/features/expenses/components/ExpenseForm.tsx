import { useState } from 'react';
import { TextField } from '../../../components/TextField';
import { EXPENSE_ITEMS, type Expense, type ExpenseInput } from '../../../api/expenses';

const fieldCls =
  'w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-sm text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine';

const PRESETS: readonly string[] = EXPENSE_ITEMS;

interface ExpenseFormProps {
  initial?: Expense;
  onSubmit: (input: ExpenseInput) => Promise<void>;
  submitLabel: string;
  onCancel: () => void;
}

export function ExpenseForm({ initial, onSubmit, submitLabel, onCancel }: ExpenseFormProps) {
  // An existing custom label (not in the presets) opens as "Others" + its text.
  const initialIsPreset = initial ? PRESETS.includes(initial.itemName) && initial.itemName !== 'Others' : true;
  const [item, setItem] = useState(initial ? (initialIsPreset ? initial.itemName : 'Others') : '');
  const [custom, setCustom] = useState(initial && !initialIsPreset ? initial.itemName : '');
  const [value, setValue] = useState(initial ? String(initial.valuePaise / 100) : '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const isOther = item === 'Others';

  async function submit() {
    setErr(null);
    const itemName = (isOther ? custom : item).trim();
    if (!itemName || itemName.length < 2) {
      setErr('Choose or enter an expense item.');
      return;
    }
    const amount = Number(value);
    if (!value || Number.isNaN(amount) || amount < 0) {
      setErr('Enter a valid amount.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ itemName, value: amount, notes: notes.trim() || undefined });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save the expense.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-ink">Expense Item</label>
        <select value={item} onChange={(e) => setItem(e.target.value)} className={fieldCls}>
          <option value="">Select an item</option>
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        {isOther ? (
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Enter item name"
            maxLength={60}
            className={`mt-2 ${fieldCls}`}
          />
        ) : null}
      </div>

      <TextField label="Value (₹)" type="number" value={value} onChange={setValue} placeholder="Enter amount" />

      <TextField label="Notes" value={notes} onChange={setNotes} placeholder="Enter Notes" />

      {err ? <p className="text-sm text-rust">{err}</p> : null}

      <div className="flex gap-2 pt-1">
        <button type="button" onClick={() => void submit()} disabled={saving} className="btn-primary">
          {saving ? 'Saving…' : submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded px-3 py-1.5 text-sm font-medium text-ink/70 hover:bg-ink/5"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
