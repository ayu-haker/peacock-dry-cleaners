import { DateTime } from 'luxon';

const IST_ZONE = 'Asia/Kolkata';

/** Display-only IST formatting — the API is the source of truth for UTC storage/computation. */
export function formatIstDate(iso: string | Date): string {
  const dt = typeof iso === 'string' ? DateTime.fromISO(iso) : DateTime.fromJSDate(iso);
  return dt.setZone(IST_ZONE).toFormat('dd LLL yyyy');
}

export function formatIstDateTime(iso: string | Date): string {
  const dt = typeof iso === 'string' ? DateTime.fromISO(iso) : DateTime.fromJSDate(iso);
  return dt.setZone(IST_ZONE).toFormat('dd LLL yyyy, hh:mm a');
}

/**
 * Compact date format for garment tags: "06/11 → 10/11" in IST.
 * If cross-year, adds 2-digit year (e.g. "28/12/26 → 02/01/27").
 */
export function formatTagDateRange(pickup: string | Date, delivery?: string | Date | null): string {
  const p = (typeof pickup === 'string' ? DateTime.fromISO(pickup) : DateTime.fromJSDate(pickup)).setZone(IST_ZONE);
  // Compact one-line range with 2-digit year, e.g. "07/11/26 - 11/11/26".
  const pFormatted = p.toFormat('dd/MM/yy');

  if (!delivery) {
    return pFormatted;
  }

  const d = (typeof delivery === 'string' ? DateTime.fromISO(delivery) : DateTime.fromJSDate(delivery)).setZone(IST_ZONE);
  if (!d.isValid) {
    return pFormatted;
  }

  return `${pFormatted} - ${d.toFormat('dd/MM/yy')}`;
}
