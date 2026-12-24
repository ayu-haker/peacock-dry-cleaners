import { useId, useState } from 'react';

interface PasswordFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  autoComplete?: 'current-password' | 'new-password';
  /** Pass an id when an external <label htmlFor> needs it; otherwise one is generated. */
  id?: string;
}

/**
 * Password input with a show/hide toggle. The toggle is a real button (not an
 * icon-only affordance) so it's keyboard-reachable and reads as text — brand.md
 * asks for never-color-only, never-icon-only controls.
 */
export function PasswordField({ label, value, onChange, required, autoComplete = 'current-password', id }: PasswordFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label htmlFor={inputId} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={inputId}
          type={visible ? 'text' : 'password'}
          required={required}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded-md border border-ink/20 bg-cream py-2 pl-3 pr-16 text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 px-3 text-sm font-medium text-pine hover:underline focus:outline-none focus-visible:ring-1 focus-visible:ring-pine"
        >
          {visible ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  );
}
