import { DIAL_CODES } from '../lib/geo';

interface PhoneFieldProps {
  label: string;
  /** E.164 dial code, e.g. "+91". */
  dialCode: string;
  /** National number — digits only; non-digits are stripped on input. */
  phone: string;
  onDialCode: (value: string) => void;
  onPhone: (value: string) => void;
  required?: boolean;
  placeholder?: string;
}

/**
 * Country code + national-number input. The number input strips anything that
 * isn't a digit, so a phone field can never hold letters. Used by the customer
 * and store forms so the WhatsApp link always has a valid international number.
 */
export function PhoneField({
  label,
  dialCode,
  phone,
  onDialCode,
  onPhone,
  required,
  placeholder = 'Phone number',
}: PhoneFieldProps) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-ink">
        {label}
        {required ? <span className="text-rust"> *</span> : null}
      </label>
      <div className="flex gap-2">
        <select
          value={dialCode}
          onChange={(e) => onDialCode(e.target.value)}
          aria-label={`${label} country code`}
          className="w-28 shrink-0 rounded-md border border-ink/20 bg-cream px-2 py-2 text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        >
          {DIAL_CODES.map((d) => (
            <option key={d.code} value={d.code}>
              {d.label}
            </option>
          ))}
        </select>
        <input
          value={phone}
          onChange={(e) => onPhone(e.target.value.replace(/[^\d]/g, ''))}
          inputMode="numeric"
          placeholder={placeholder}
          required={required}
          className="min-w-0 flex-1 rounded-md border border-ink/20 bg-cream px-3 py-2 text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
      </div>
    </div>
  );
}
