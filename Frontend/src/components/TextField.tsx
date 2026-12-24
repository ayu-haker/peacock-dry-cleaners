interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
}

export function TextField({ label, value, onChange, type = 'text', required, placeholder }: TextFieldProps) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-ink">{label}</label>
      <input
        type={type}
        required={required}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-ink/20 bg-cream px-3 py-2 text-ink focus:border-pine focus:outline-none focus:ring-1 focus:ring-pine"
      />
    </div>
  );
}
