import type { ReactNode } from 'react';

/**
 * Brand palette has no dedicated "surface" token and NEVER plain white for
 * app backgrounds (brand.md) — so cards stay bg-cream like the page and get
 * separation from a ring + shadow instead of a color change.
 */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg bg-cream ring-1 ring-ink/10 shadow-sm p-5 ${className}`}>{children}</div>
  );
}
