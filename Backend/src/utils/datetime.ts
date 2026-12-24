import { DateTime } from 'luxon';

/**
 * All timestamps are persisted in UTC (Mongoose Date). Conversion to/from
 * IST happens only at the edges (input + display) and for report bucketing.
 * See AGENTS.md §4 — this is LOCKED, high-risk: a 12:30 AM IST order must not
 * land in the wrong day/month/FY just because the server queried in UTC.
 */
export const IST_ZONE = 'Asia/Kolkata';

export interface DateRange {
  start: Date;
  end: Date;
}

export function nowIst(): DateTime {
  return DateTime.now().setZone(IST_ZONE);
}

export function toIst(date: Date): DateTime {
  return DateTime.fromJSDate(date).setZone(IST_ZONE);
}

/** Start-of-day (inclusive) .. start-of-next-day (exclusive), in IST, returned as UTC Date bounds for a Mongo range query. */
export function istDayRange(reference: Date = new Date()): DateRange {
  const ist = toIst(reference);
  const start = ist.startOf('day');
  const end = start.plus({ days: 1 });
  return { start: start.toUTC().toJSDate(), end: end.toUTC().toJSDate() };
}

/** IST day range for a "yyyy-mm-dd" string (as UTC bounds), or null if invalid. */
export function istDayRangeFromIso(dateStr: string): DateRange | null {
  const start = DateTime.fromISO(dateStr, { zone: IST_ZONE }).startOf('day');
  if (!start.isValid) return null;
  return { start: start.toUTC().toJSDate(), end: start.plus({ days: 1 }).toUTC().toJSDate() };
}

/** Start-of-month (inclusive) .. start-of-next-month (exclusive), in IST. */
export function istMonthRange(reference: Date = new Date()): DateRange {
  const ist = toIst(reference);
  const start = ist.startOf('month');
  const end = start.plus({ months: 1 });
  return { start: start.toUTC().toJSDate(), end: end.toUTC().toJSDate() };
}

/**
 * Indian financial year: 1 Apr - 31 Mar, computed on IST boundaries.
 * Label format "25-26" for FY 2025-04-01 .. 2026-03-31.
 */
export function financialYear(reference: Date = new Date()): DateRange & { label: string } {
  const ist = toIst(reference);
  const startYear = ist.month >= 4 ? ist.year : ist.year - 1;
  const start = DateTime.fromObject({ year: startYear, month: 4, day: 1 }, { zone: IST_ZONE }).startOf('day');
  const end = start.plus({ years: 1 });
  const label = `${String(startYear).slice(-2)}-${String(startYear + 1).slice(-2)}`;
  return { start: start.toUTC().toJSDate(), end: end.toUTC().toJSDate(), label };
}

export function financialYearLabel(reference: Date = new Date()): string {
  return financialYear(reference).label;
}
