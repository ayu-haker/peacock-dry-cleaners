import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  orderCounterKey,
  invoiceCounterKey,
  garmentCounterKey,
  customerCounterKey,
} from '../utils/counter';

// The counter keys are the atomic-sequence namespaces — order numbers are
// gapless PER store PER FY, garment/customer numbers never reset per store.
test('order counter is scoped per store per financial year', () => {
  assert.equal(orderCounterKey('STORE1', '26-27'), 'order:STORE1:26-27');
  assert.notEqual(orderCounterKey('STORE1', '26-27'), orderCounterKey('STORE1', '25-26'));
  assert.notEqual(orderCounterKey('STORE1', '26-27'), orderCounterKey('STORE2', '26-27'));
});

test('invoice counter is scoped per GSTIN per financial year', () => {
  assert.equal(invoiceCounterKey('27ABCDE1234F1Z5', '26-27'), 'invoice:27ABCDE1234F1Z5:26-27');
});

test('garment and customer counters are per store (never reset)', () => {
  assert.equal(garmentCounterKey('STORE1'), 'garment:STORE1');
  assert.equal(customerCounterKey('STORE1'), 'customer:STORE1');
  assert.notEqual(garmentCounterKey('STORE1'), garmentCounterKey('STORE2'));
});
