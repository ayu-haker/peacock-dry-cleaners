import assert from 'node:assert/strict';
import { test } from 'node:test';
import { derivePaymentStatus } from '../modules/orders/orderPayments';

test('derivePaymentStatus: nothing paid is unpaid', () => {
  assert.equal(derivePaymentStatus(0, 50000), 'unpaid');
});

test('derivePaymentStatus: some paid is partial', () => {
  assert.equal(derivePaymentStatus(20000, 50000), 'partial');
  assert.equal(derivePaymentStatus(49999, 50000), 'partial');
});

test('derivePaymentStatus: exactly covered is paid', () => {
  assert.equal(derivePaymentStatus(50000, 50000), 'paid');
});

test('derivePaymentStatus: over-covered still reads paid (guarded path prevents it upstream)', () => {
  assert.equal(derivePaymentStatus(50001, 50000), 'paid');
});

test('derivePaymentStatus: zero-total order reads paid (matches legacy behaviour)', () => {
  assert.equal(derivePaymentStatus(0, 0), 'paid');
});
