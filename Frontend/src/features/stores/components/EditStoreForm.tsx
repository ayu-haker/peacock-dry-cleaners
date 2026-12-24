import { useState, type FormEvent } from 'react';
import { PhoneField } from '../../../components/PhoneField';
import { TextField } from '../../../components/TextField';
import { extractErrorMessage } from '../../../lib/apiError';
import * as storesApi from '../../../api/stores';
import type { Store } from '../../../api/stores';

interface EditStoreFormProps {
  store: Store;
  onSaved: (store: Store) => void;
  onCancel: () => void;
}

/** Store code is immutable (baked into order refs / customer codes / barcodes), so it's shown read-only. */
export function EditStoreForm({ store, onSaved, onCancel }: EditStoreFormProps) {
  const [name, setName] = useState(store.name);
  const [dialCode, setDialCode] = useState(store.dialCode ?? '+91');
  const [phone, setPhone] = useState(store.phone);
  const [gstin, setGstin] = useState(store.gstin ?? '');
  const [maxDiscountPct, setMaxDiscountPct] = useState(String(store.maxDiscountPct ?? 20));
  const [gstEnabled, setGstEnabled] = useState(store.gstEnabled ?? false);
  const [line1, setLine1] = useState(store.address.line1);
  const [line2, setLine2] = useState(store.address.line2 ?? '');
  const [city, setCity] = useState(store.address.city);
  const [state, setState] = useState(store.address.state);
  const [pincode, setPincode] = useState(store.address.pincode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (phone.length < 7 || phone.length > 15) {
      setError('Enter a valid store phone number.');
      return;
    }
    setSubmitting(true);
    try {
      const updated = await storesApi.updateStore(store._id, {
        name,
        phone,
        dialCode,
        gstin: gstin.trim(),
        maxDiscountPct: maxDiscountPct ? Number(maxDiscountPct) : undefined,
        gstEnabled,
        address: { line1, line2: line2 || undefined, city, state, pincode },
      });
      onSaved(updated);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div>
        <label className="mb-1 block text-sm font-medium text-ink">Store code</label>
        <p className="rounded-md bg-ink/5 px-3 py-2 text-sm text-ink/60">{store.code} (cannot be changed)</p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField label="Store name" value={name} onChange={setName} required />
        <PhoneField
          label="Store phone"
          dialCode={dialCode}
          phone={phone}
          onDialCode={setDialCode}
          onPhone={setPhone}
          required
        />
        <TextField label="GSTIN (optional)" placeholder="Leave blank if not registered" value={gstin} onChange={setGstin} />
        <TextField label="Max discount %" type="number" value={maxDiscountPct} onChange={setMaxDiscountPct} />
        <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
          <input type="checkbox" checked={gstEnabled} onChange={(e) => setGstEnabled(e.target.checked)} className="h-4 w-4 accent-pine" />
          Charge GST on this store's bills
        </label>
        <TextField label="Address line 1" value={line1} onChange={setLine1} required />
        <TextField label="Address line 2 (optional)" value={line2} onChange={setLine2} />
        <TextField label="City" value={city} onChange={setCity} required />
        <TextField label="State" value={state} onChange={setState} required />
        <TextField label="Pincode" value={pincode} onChange={setPincode} required />
      </div>

      {error ? <p className="text-error text-sm">{error}</p> : null}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded px-3 py-1.5 text-sm font-medium text-ink/70 hover:bg-ink/5"
        >
          Cancel
        </button>
        <button type="submit" disabled={submitting} className="btn-primary">
          {submitting ? 'Saving…' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
