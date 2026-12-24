import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

/**
 * Concurrency tests for the guarded payment path. These need a real MongoDB
 * (the overpay guard is an atomic `$expr` update — not something a mock can
 * prove), so they are gated behind TEST_MONGODB_URI and skipped otherwise.
 *
 * Run locally / in CI:  TEST_MONGODB_URI=mongodb://127.0.0.1:27017/laundrify_test npm test
 *
 * App modules are imported *dynamically inside before()* on purpose: importing
 * them pulls in config/env, which process.exit()s when MONGODB_URI is unset, so
 * a static import would kill the whole suite in environments without a DB.
 */
const URI = process.env.TEST_MONGODB_URI;

describe('payment integrity (integration)', { skip: URI ? false : 'set TEST_MONGODB_URI to run' }, () => {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  let mongoose: any;
  let Types: any;
  let Order: any;
  let Payment: any;
  let recordPayment: any;
  /* eslint-enable @typescript-eslint/no-explicit-any */

  before(async () => {
    process.env.MONGODB_URI = URI;
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'integration-test-secret';

    const mongooseNs = await import('mongoose');
    mongoose = mongooseNs.default ?? mongooseNs;
    Types = mongoose.Types;
    Order = (await import('../modules/orders/orders.model.js')).Order;
    Payment = (await import('../modules/payments/payments.model.js')).Payment;
    recordPayment = (await import('../modules/orders/orders.service.js')).recordPayment;

    await mongoose.connect(URI);
  });

  after(async () => {
    if (mongoose) await mongoose.disconnect();
  });

  async function seedOrder(totalPaise: number): Promise<{ id: string; storeId: unknown }> {
    const storeId = new Types.ObjectId();
    const doc = await Order.create({
      storeId,
      customerId: new Types.ObjectId(),
      orderRef: `TEST/${new Types.ObjectId().toString().slice(-6)}`,
      fyLabel: '25-26',
      seq: 1,
      status: 'READY_AT_STORE',
      lines: [],
      subtotal: totalPaise,
      total: totalPaise,
      amountPaid: 0,
      paymentStatus: 'unpaid',
      createdBy: new Types.ObjectId(),
    });
    return { id: doc._id.toString(), storeId };
  }

  test('5 concurrent full payments: exactly one succeeds, never overpays, one ledger row', async () => {
    const total = 50000; // ₹500
    const { id, storeId } = await seedOrder(total);

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        recordPayment(id, { storeId }, { amount: 500, method: 'cash' }, new Types.ObjectId().toString()),
      ),
    );

    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const why = results
      .filter((r) => r.status === 'rejected')
      .map((r) => String((r as PromiseRejectedResult).reason?.message ?? (r as PromiseRejectedResult).reason));
    assert.equal(ok, 1, `exactly one of the concurrent full payments should succeed; rejections=${JSON.stringify(why)}`);

    const reloaded = await Order.findById(id);
    assert.equal(reloaded.amountPaid, total, 'amountPaid must never exceed total');
    assert.equal(reloaded.paymentStatus, 'paid');
    assert.equal(await Payment.countDocuments({ orderId: id }), 1, 'exactly one Payment ledger row');
  });

  test('two partials that sum to the total leave paymentStatus=paid, not partial (no lost update)', async () => {
    const total = 100000; // ₹1000
    const { id, storeId } = await seedOrder(total);

    const results = await Promise.allSettled([
      recordPayment(id, { storeId }, { amount: 400, method: 'cash' }, new Types.ObjectId().toString()),
      recordPayment(id, { storeId }, { amount: 600, method: 'cash' }, new Types.ObjectId().toString()),
    ]);

    const why2 = results
      .filter((r) => r.status === 'rejected')
      .map((r) => String((r as PromiseRejectedResult).reason?.message ?? (r as PromiseRejectedResult).reason));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2, `both partials fit the balance; rejections=${JSON.stringify(why2)}`);

    const reloaded = await Order.findById(id);
    assert.equal(reloaded.amountPaid, total);
    assert.equal(reloaded.paymentStatus, 'paid', 'status must reflect the committed amountPaid, not a stale snapshot');
    assert.equal(await Payment.countDocuments({ orderId: id }), 2);
  });

  test('round-off waives the odd rupees: order paid, total drops to the cash collected', async () => {
    const total = 50300; // ₹503 balance
    const { id, storeId } = await seedOrder(total);

    // Collect ₹500 and waive the ₹3 — the order should settle, not linger partial.
    await recordPayment(id, { storeId }, { amount: 500, method: 'cash', roundOff: true }, new Types.ObjectId().toString());

    const reloaded = await Order.findById(id);
    assert.equal(reloaded.amountPaid, 50000, 'only the cash collected is recorded as paid');
    assert.equal(reloaded.total, 50000, 'total drops by the waived ₹3 so revenue reflects actual cash');
    assert.equal(reloaded.roundOff, -300, 'the ₹3 waive is captured in roundOff for the year-end tally');
    assert.equal(reloaded.paymentStatus, 'paid');
    assert.equal(await Payment.countDocuments({ orderId: id }), 1, 'one ledger row for the ₹500 cash (the waive is not a payment)');
  });

  test('round-off refuses to waive more than ₹9', async () => {
    const total = 51500; // ₹515 balance
    const { id, storeId } = await seedOrder(total);

    await assert.rejects(
      () => recordPayment(id, { storeId }, { amount: 500, method: 'cash', roundOff: true }, new Types.ObjectId().toString()),
      /up to ₹9/,
    );

    const reloaded = await Order.findById(id);
    assert.equal(reloaded.total, total, 'a rejected round-off leaves the order untouched');
    assert.equal(reloaded.amountPaid, 0);
  });

  test('concurrent partial payments stop at the balance (ledger == amountPaid)', async () => {
    const total = 50000; // ₹500 balance
    const { id, storeId } = await seedOrder(total);

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        recordPayment(id, { storeId }, { amount: 300, method: 'cash' }, new Types.ObjectId().toString()),
      ),
    );

    const ok = results.filter((r) => r.status === 'fulfilled').length;
    const why3 = results
      .filter((r) => r.status === 'rejected')
      .map((r) => String((r as PromiseRejectedResult).reason?.message ?? (r as PromiseRejectedResult).reason));
    assert.equal(ok, 1, `only one ₹300 payment fits a ₹500 balance under this race; rejections=${JSON.stringify(why3)}`);

    const reloaded = await Order.findById(id);
    assert.equal(reloaded.amountPaid, 30000);
    assert.equal(await Payment.countDocuments({ orderId: id }), 1);
  });
});
