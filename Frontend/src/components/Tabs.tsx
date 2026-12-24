interface TabOption<T extends string> {
  value: T;
  label: string;
}

interface TabsProps<T extends string> {
  options: Array<TabOption<T>>;
  value: T;
  onChange: (value: T) => void;
}

export function Tabs<T extends string>({ options, value, onChange }: TabsProps<T>) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          role="tab"
          aria-selected={opt.value === value}
          onClick={() => onChange(opt.value)}
          className={
            'rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors ' +
            (opt.value === value
              ? 'bg-pine text-cream'
              : 'bg-cream text-ink/70 ring-1 ring-ink/15 hover:bg-ink/5')
          }
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
