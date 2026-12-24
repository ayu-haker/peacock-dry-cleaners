import { useState, type FormEvent } from 'react';
import { PasswordField } from '../../../components/PasswordField';
import { PhoneField } from '../../../components/PhoneField';
import { TextField } from '../../../components/TextField';
import { extractErrorMessage } from '../../../lib/apiError';
import * as storesApi from '../../../api/stores';
import type { Store } from '../../../api/stores';

const EMPTY_FORM = {
  name: '',
  code: '',
  gstin: '',
  maxDiscountPct: '20',
  phone: '',
  dialCode: '+91',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  pincode: '',
  ownerName: '',
  ownerEmail: '',
  ownerPhone: '',
  ownerDialCode: '+91',
  ownerPassword: '',
};

interface CreateStoreFormProps {
  suggestedCode: string;
  onCreated: (store: Store, ownerEmail: string) => void;
}

export function CreateStoreForm({ suggestedCode, onCreated }: CreateStoreFormProps) {
  const [form, setForm] = useState({ ...EMPTY_FORM, code: suggestedCode });
  const [gstEnabled, setGstEnabled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setField<K extends keyof typeof EMPTY_FORM>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.phone.length < 7 || form.phone.length > 15) {
      setError('Enter a valid store phone number.');
      return;
    }
    if (form.ownerPhone.length < 7 || form.ownerPhone.length > 15) {
      setError('Enter a valid owner phone number.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await storesApi.createStore({
        name: form.name,
        code: form.code,
        gstin: form.gstin.trim() || undefined,
        maxDiscountPct: form.maxDiscountPct ? Number(form.maxDiscountPct) : undefined,
        gstEnabled,
        phone: form.phone,
        dialCode: form.dialCode,
        address: {
          line1: form.addressLine1,
          line2: form.addressLine2 || undefined,
          city: form.city,
          state: form.state,
          pincode: form.pincode,
        },
        owner: {
          name: form.ownerName,
          email: form.ownerEmail,
          phone: form.ownerPhone,
          dialCode: form.ownerDialCode,
          password: form.ownerPassword,
        },
      });
      onCreated(created, form.ownerEmail);
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-6">
      <div>
        <h3 className="mb-2 text-sm font-medium text-ink/70">Store details</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Store name" value={form.name} onChange={(v) => setField('name', v)} required />
          <TextField label="Store code" value={form.code} onChange={(v) => setField('code', v)} required />
          <TextField
            label="GSTIN (optional)"
            placeholder="Add later if not registered yet"
            value={form.gstin}
            onChange={(v) => setField('gstin', v)}
          />
          <PhoneField
            label="Store phone"
            dialCode={form.dialCode}
            phone={form.phone}
            onDialCode={(v) => setField('dialCode', v)}
            onPhone={(v) => setField('phone', v)}
            required
          />
          <TextField
            label="Max discount %"
            type="number"
            placeholder="20"
            value={form.maxDiscountPct}
            onChange={(v) => setField('maxDiscountPct', v)}
          />
          <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={gstEnabled} onChange={(e) => setGstEnabled(e.target.checked)} className="h-4 w-4 accent-pine" />
            Charge GST on this store's bills (leave off for an unregistered shop)
          </label>
          <TextField
            label="Address line 1"
            value={form.addressLine1}
            onChange={(v) => setField('addressLine1', v)}
            required
          />
          <TextField
            label="Address line 2 (optional)"
            value={form.addressLine2}
            onChange={(v) => setField('addressLine2', v)}
          />
          <TextField label="City" value={form.city} onChange={(v) => setField('city', v)} required />
          <TextField label="State" value={form.state} onChange={(v) => setField('state', v)} required />
          <TextField label="Pincode" value={form.pincode} onChange={(v) => setField('pincode', v)} required />
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium text-ink/70">Franchise owner login</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Owner name" value={form.ownerName} onChange={(v) => setField('ownerName', v)} required />
          <TextField
            label="Owner email"
            type="email"
            value={form.ownerEmail}
            onChange={(v) => setField('ownerEmail', v)}
            required
          />
          <PhoneField
            label="Owner phone"
            dialCode={form.ownerDialCode}
            phone={form.ownerPhone}
            onDialCode={(v) => setField('ownerDialCode', v)}
            onPhone={(v) => setField('ownerPhone', v)}
            required
          />
          <PasswordField
            label="Owner password"
            autoComplete="new-password"
            value={form.ownerPassword}
            onChange={(v) => setField('ownerPassword', v)}
            required
          />
        </div>
      </div>

      {error ? <p className="text-error text-sm">{error}</p> : null}

      <button type="submit" disabled={submitting} className="btn-cta">
        {submitting ? 'Creating…' : 'Create store'}
      </button>
    </form>
  );
}
