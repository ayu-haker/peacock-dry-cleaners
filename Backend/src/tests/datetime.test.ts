import { test } from 'node:test';
import assert from 'node:assert/strict';
import { financialYear, financialYearLabel } from '../utils/datetime';

test('Indian financial year runs April→March', () => {
  // 15 Jun 2026 → FY 2026-27
  assert.equal(financialYearLabel(new Date('2026-06-15T06:00:00Z')), '26-27');
  // 1 Apr 2026 (IST) → first day of FY 2026-27
  assert.equal(financialYearLabel(new Date('2026-04-01T00:00:00+05:30')), '26-27');
  // 31 Mar 2026 (IST) → still FY 2025-26
  assert.equal(financialYearLabel(new Date('2026-03-31T23:59:00+05:30')), '25-26');
  // 1 Jan 2027 → FY 2026-27 (Jan..Mar belong to the FY that started the prior April)
  assert.equal(financialYearLabel(new Date('2027-01-01T06:00:00Z')), '26-27');
});

test('financial year boundaries are correct UTC instants', () => {
  const fy = financialYear(new Date('2026-06-15T06:00:00Z'));
  // Starts 1 Apr 2026 IST = 31 Mar 2026 18:30 UTC
  assert.equal(fy.start.toISOString(), '2026-03-31T18:30:00.000Z');
  // Ends exactly one year later
  assert.equal(fy.end.toISOString(), '2027-03-31T18:30:00.000Z');
});
