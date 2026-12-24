import { useState, type FormEvent } from 'react';
import { TextField } from '../../../components/TextField';
import { PhoneField } from '../../../components/PhoneField';
import { extractErrorMessage } from '../../../lib/apiError';
import { MAJOR_INDIAN_CITIES, INDIAN_STATES } from '../../../lib/geo';
import {
  CUSTOMER_SOURCES,
  CUSTOMER_SOURCE_LABELS,
  type Customer,
  type CustomerInput,
  type CustomerStatus,
} from '../../../api/customers';

const OTHER_CITY = 'Other';

interface CustomerFormProps {
  initial?: Customer;
  onSubmit: (input: CustomerInput & { status?: CustomerStatus }) => Promise<void>;
  submitLabel: string;
}

function selectClass() {
  return 'w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine';
}

export function CustomerForm({ initial, onSubmit, submitLabel }: CustomerFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [dialCode, setDialCode] = useState(initial?.dialCode ?? '+91');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const initialCityIsMajor = initial?.city ? (MAJOR_INDIAN_CITIES as readonly string[]).includes(initial.city) : true;
  const [city, setCity] = useState(initialCityIsMajor ? (initial?.city ?? '') : OTHER_CITY);
  const [otherCity, setOtherCity] = useState(initialCityIsMajor ? '' : (initial?.city ?? ''));
  const [state, setState] = useState(initial?.state ?? '');
  const [pincode, setPincode] = useState(initial?.pincode ?? '');
  const [gstNo, setGstNo] = useState(initial?.gstNo ?? '');
  const [defaultDiscountPct, setDefaultDiscountPct] = useState(initial?.defaultDiscountPct ? String(initial.defaultDiscountPct) : '');
  const [source, setSource] = useState(initial?.source ?? 'walk_in');
  const [referredBy, setReferredBy] = useState(initial?.referredBy ?? '');
  const [status, setStatus] = useState<CustomerStatus>(initial?.status ?? 'active');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      setError('Enter a valid phone number.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        name,
        phone: phoneDigits,
        dialCode,
        email: email || undefined,
        address: address || undefined,
        city: (city === OTHER_CITY ? otherCity : city) || undefined,
        state: state || undefined,
        pincode: pincode || undefined,
        gstNo: gstNo || undefined,
        defaultDiscountPct: defaultDiscountPct ? Number(defaultDiscountPct) : undefined,
        source,
        referredBy: source === 'referred' ? referredBy || undefined : undefined,
        ...(initial ? { status } : {}),
      });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField label="Name" value={name} onChange={setName} required />
        <PhoneField
          label="Mobile"
          dialCode={dialCode}
          phone={phone}
          onDialCode={setDialCode}
          onPhone={setPhone}
          required
        />
        <TextField label="Email" type="email" value={email} onChange={setEmail} />
        <TextField label="Address" value={address} onChange={setAddress} />

        <div>
          <label className="mb-1 block text-sm font-medium text-ink">City</label>
          <select value={city} onChange={(e) => setCity(e.target.value)} className={selectClass()}>
            <option value="">-- Select city --</option>
            {MAJOR_INDIAN_CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value={OTHER_CITY}>Other</option>
          </select>
          {city === OTHER_CITY ? (
            <input
              value={otherCity}
              onChange={(e) => setOtherCity(e.target.value)}
              placeholder="Enter city"
              className={selectClass() + ' mt-2'}
            />
          ) : null}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-ink">State</label>
          <select value={state} onChange={(e) => setState(e.target.value)} className={selectClass()}>
            <option value="">-- Select state --</option>
            {INDIAN_STATES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <TextField label="Pincode" value={pincode} onChange={setPincode} />
        <TextField label="GST No." value={gstNo} onChange={setGstNo} />
        <TextField label="Standing discount %" type="number" placeholder="e.g. 10 for a regular" value={defaultDiscountPct} onChange={setDefaultDiscountPct} />

        <div>
          <label className="mb-1 block text-sm font-medium text-ink">Source</label>
          <select
            value={source}
            onChange={(e) => setSource(e.target.value as (typeof CUSTOMER_SOURCES)[number])}
            className={selectClass()}
          >
            {CUSTOMER_SOURCES.map((s) => (
              <option key={s} value={s}>
                {CUSTOMER_SOURCE_LABELS[s]}
              </option>
            ))}
          </select>
        </div>

        {source === 'referred' ? (
          <TextField label="Referred by" value={referredBy} onChange={setReferredBy} placeholder="Name or phone" />
        ) : null}

        {initial ? (
          <div>
            <label className="mb-1 block text-sm font-medium text-ink">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as CustomerStatus)}
              className={selectClass()}
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        ) : null}
      </div>

      {error ? <p className="text-error text-sm">{error}</p> : null}

      <button type="submit" disabled={submitting} className="btn-primary">
        {submitting ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
