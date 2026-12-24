import type { ReactNode } from 'react';

interface BadgeProps {
  tone?: 'neutral' | 'pine' | 'error';
  children: ReactNode;
}

/** Neutral/pine badges for status chips; error tone is the only place rust may appear (brand.md). */
export function Badge({ tone = 'neutral', children }: BadgeProps) {
  const toneClasses = {
    neutral: 'bg-ink/5 text-ink ring-1 ring-ink/10',
    pine: 'bg-pine text-cream',
    error: 'bg-rust text-cream',
  }[tone];

  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium ${toneClasses}`}>
      {children}
    </span>
  );
}
