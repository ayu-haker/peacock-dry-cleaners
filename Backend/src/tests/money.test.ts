import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rupeesToPaise,
  paiseToRupees,
  formatPaiseAsInr,
  splitIntraStateGst,
  calcIgst,
  roundToNearestRupee,
} from '../utils/money';

test('rupeesToPaise converts and rounds to integer paise', () => {
  assert.equal(rupeesToPaise(189), 18900);
  assert.equal(rupeesToPaise(2.5), 250);
  assert.equal(rupeesToPaise(0.1), 10);
  // floating-point safe: 19.99 * 100 must not become 1998.9999
  assert.equal(rupeesToPaise(19.99), 1999);
  assert.ok(Number.isInteger(rupeesToPaise(123.456)));
});

test('paiseToRupees is the inverse for display', () => {
  assert.equal(paiseToRupees(18900), 189);
});

test('formatPaiseAsInr uses Indian grouping and 2 decimals', () => {
  assert.equal(formatPaiseAsInr(123456), '1,234.56');
  assert.equal(formatPaiseAsInr(18900), '189.00');
  assert.equal(formatPaiseAsInr(0), '0.00');
});

test('splitIntraStateGst halves the tax and the remainder stays on SGST', () => {
  // 18% of ₹189 = ₹34.02 = 3402 paise, split 1701/1701
  assert.deepEqual(splitIntraStateGst(18900, 18), { cgst: 1701, sgst: 1701 });
  // odd total paise: the odd paisa lands on sgst so cgst+sgst === total
  const { cgst, sgst } = splitIntraStateGst(12345, 18); // 2222.1 -> 2222
  assert.equal(cgst + sgst, Math.round((12345 * 18) / 100));
  assert.ok(sgst - cgst === 0 || sgst - cgst === 1);
});

test('calcIgst is the full rate', () => {
  assert.equal(calcIgst(18900, 18), 3402);
  assert.equal(calcIgst(10000, 5), 500);
});

test('GST is zero when the rate is zero (GST toggle off)', () => {
  assert.deepEqual(splitIntraStateGst(18900, 0), { cgst: 0, sgst: 0 });
  assert.equal(calcIgst(18900, 0), 0);
});

test('roundToNearestRupee returns the rounded total and the round-off delta', () => {
  // 29750 paise -> ₹297.50 -> rounds up to ₹298.00, roundOff +50
  assert.deepEqual(roundToNearestRupee(29750), { rounded: 29800, roundOff: 50 });
  // 42930 -> ₹429.30 -> down to ₹429.00, roundOff -30
  assert.deepEqual(roundToNearestRupee(42930), { rounded: 42900, roundOff: -30 });
  // exact rupee: no round-off
  assert.deepEqual(roundToNearestRupee(18900), { rounded: 18900, roundOff: 0 });
});

test('round-off never loses money: rounded === total + roundOff', () => {
  for (const paise of [1, 49, 50, 51, 29750, 42930, 100001]) {
    const { rounded, roundOff } = roundToNearestRupee(paise);
    assert.equal(rounded, paise + roundOff);
    assert.equal(rounded % 100, 0);
  }
});
