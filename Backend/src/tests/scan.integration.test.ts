import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

/**
 * Database-backed tests for barcode scanning (v2.28.0). The guards being proven
 * — atomic single-mark, duplicate-skip, single status transition under
 * concurrency — are real MongoDB behaviour, so a mock can't prove them. Gated
 * behind TEST_MONGODB_URI (CI sets it to the mongo:7 service), skipped otherwise.
 *
 *   TEST_MONGODB_URI=mongodb://127.0.0.1:27017/laundrify_scan_test npm test
 *
 * App modules are imported dynamically inside before(): importing them pulls in
 * config/env, which process.exit()s when MONGODB_URI is unset.
 */
const URI = process.env.TEST_MONGODB_URI;

describe('barcode scanning (integration)', { skip: URI ? false : 'set TEST_MONGODB_URI to run' }, () => {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  let mongoose: any;
  let Types: any;
  let Order: any;
  let Store: any;
  let scanGarment: any;
  let advanceOrderStatus: any;
  let scanGarmentHandler: any;
  let getHqStoreId: any;
  /* eslint-enable @typescript-eslint/no-explicit-any */

  const uid = () => new Types.ObjectId().toString();
  const tok = () => new Types.ObjectId().toString().slice(-6).toUpperCase();

  before(async () => {
    process.env.MONGODB_URI = URI;
    if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'integration-test-secret';

    const mongooseNs = await import('mongoose');
    mongoose = mongooseNs.default ?? mongooseNs;
    Types = mongoose.Types;
    Order = (await import('../modules/orders/orders.model.js')).Order;
    Store = (await import('../modules/stores/stores.model.js')).Store;
    const svc = await import('../modules/orders/orders.service.js');
    scanGarment = svc.scanGarment;
    advanceOrderStatus = svc.advanceOrderStatus;
    scanGarmentHandler = (await import('../modules/orders/orders.controller.js')).scanGarmentHandler;
    getHqStoreId = (await import('../modules/stores/stores.service.js')).getHqStoreId;

    await mongoose.connect(URI);
  });

  after(async () => {
    if (mongoose) await mongoose.disconnect();
  });

  // --- fixtures -------------------------------------------------------------

  async function makeStore(opts: { hq?: boolean } = {}) {
    const code = `T${tok()}`;
    const store = await Store.create({
      name: `Store ${code}`,
      code,
      address: { line1: '1 Test Rd', city: 'Chennai', state: 'TN', pincode: '600001' },
      phone: '9000000000',
      isHeadquarters: !!opts.hq,
    });
    return store;
  }

  /** A garment (item) line with its own barcode. */
  function garment(barcode: string, seq: number, extra: Record<string, unknown> = {}) {
    return {
      lineType: 'item',
      description: 'Shirt',
      service: 'dry_cleaning',
      garmentSeq: seq,
      continuousNumber: seq,
      barcodeValue: barcode,
      qty: 1,
      unitPrice: 10000,
      sacCode: '999712',
      gstRate: 0,
      lineTotal: 10000,
      ...extra,
    };
  }

  /** Seed an order with `pieces` barcoded garments; returns the order id + barcodes. */
  async function seedOrder(opts: {
    status: string;
    pieces: number;
    store?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
    extraLines?: Record<string, unknown>[];
  }) {
    const store = opts.store ?? (await makeStore());
    const t = tok();
    const barcodes = Array.from({ length: opts.pieces }, (_, i) => `${store.code}/25-26/${t}-${String(i + 1).padStart(2, '0')}`);
    const lines = [...barcodes.map((b, i) => garment(b, i + 1)), ...(opts.extraLines ?? [])];
    const doc = await Order.create({
      storeId: store._id,
      customerId: new Types.ObjectId(),
      orderRef: `${store.code}/25-26/${t}`,
      fyLabel: '25-26',
      seq: 1,
      status: opts.status,
      lines,
      subtotal: 10000 * opts.pieces,
      total: 10000 * opts.pieces,
      amountPaid: 0,
      paymentStatus: 'unpaid',
      createdBy: new Types.ObjectId(),
    });
    return { id: doc._id.toString(), storeId: store._id, store, barcodes };
  }

  const receivedCount = async (id: string): Promise<number> => {
    const o = await Order.findById(id);
    return o.lines.filter((l: any) => l.garmentSeq != null && l.receivedAtHqAt).length; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const historyCount = async (id: string, status: string): Promise<number> => {
    const o = await Order.findById(id);
    return o.statusHistory.filter((h: any) => h.status === status).length; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  // --- 1. valid scan --------------------------------------------------------

  test('valid scan resolves the garment and records it exactly once', async () => {
    const { id, barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 3 });
    const r = await scanGarment(barcodes[0], 'receive', uid());
    assert.equal(r.duplicate, false);
    assert.equal(r.expected, 3);
    assert.equal(r.scanned, 1);
    assert.equal(r.remaining, 2);
    assert.equal(r.complete, false);
    assert.equal(r.status, 'SENT_TO_HQ');
    assert.equal(await receivedCount(id), 1);
  });

  // --- 2. duplicate scan → soft skip ---------------------------------------

  test('scanning the same garment twice skips the second (no double count)', async () => {
    const { id, barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 3 });
    await scanGarment(barcodes[0], 'receive', uid());
    const again = await scanGarment(barcodes[0], 'receive', uid());
    assert.equal(again.duplicate, true, 'second scan is flagged as a skipped duplicate');
    assert.equal(again.scanned, 1, 'count does not increment on the duplicate');
    assert.equal(await receivedCount(id), 1);
  });

  // --- 3. last-piece advances the status exactly once -----------------------

  test('scanning the final piece advances the order once with the right count', async () => {
    const { id, barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 2 });
    await scanGarment(barcodes[0], 'receive', uid());
    const last = await scanGarment(barcodes[1], 'receive', uid());
    assert.equal(last.complete, true);
    assert.equal(last.remaining, 0);
    assert.equal(last.status, 'RECEIVED_AT_HQ');
    const o = await Order.findById(id);
    assert.equal(o.status, 'RECEIVED_AT_HQ');
    assert.equal(await historyCount(id, 'RECEIVED_AT_HQ'), 1);
    const entry = o.statusHistory.find((h: any) => h.status === 'RECEIVED_AT_HQ'); // eslint-disable-line @typescript-eslint/no-explicit-any
    assert.equal(entry.count, 2, 'handshake count recorded');
  });

  // --- 4. concurrent scans of the SAME garment ------------------------------

  test('5 concurrent scans of one garment: marked once, others skip', async () => {
    const { id, barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 3 });
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => scanGarment(barcodes[0], 'receive', uid())));
    const fulfilled = results.filter((r) => r.status === 'fulfilled') as PromiseFulfilledResult<any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    assert.equal(fulfilled.length, 5, 'none throw — duplicates are soft skips');
    const fresh = fulfilled.filter((r) => r.value.duplicate === false).length;
    assert.equal(fresh, 1, 'exactly one scan actually claims the garment');
    assert.equal(await receivedCount(id), 1, 'the garment is stamped exactly once');
  });

  // --- 5. concurrent FINAL-piece scans → single transition ------------------

  test('concurrent scans of the last two pieces: exactly one status transition', async () => {
    const { id, barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 2 });
    await Promise.allSettled([
      scanGarment(barcodes[0], 'receive', uid()),
      scanGarment(barcodes[1], 'receive', uid()),
    ]);
    const o = await Order.findById(id);
    assert.equal(o.status, 'RECEIVED_AT_HQ');
    assert.equal(await receivedCount(id), 2, 'both pieces stamped');
    assert.equal(await historyCount(id, 'RECEIVED_AT_HQ'), 1, 'never a duplicate status transition');
  });

  // --- 6. invalid / malformed barcode ---------------------------------------

  test('unknown barcode is rejected; empty barcode is rejected', async () => {
    await assert.rejects(() => scanGarment(`NOPE/${tok()}`, 'receive', uid()), /Unknown barcode/);
    await assert.rejects(() => scanGarment('   ', 'receive', uid()), /Empty barcode/);
  });

  // --- 7. wrong order status ------------------------------------------------

  test('a receive scan is rejected when the order is not SENT_TO_HQ', async () => {
    const { id, barcodes } = await seedOrder({ status: 'IN_PROCESS', pieces: 2 });
    await assert.rejects(() => scanGarment(barcodes[0], 'receive', uid()), /not ready to be received/);
    assert.equal(await receivedCount(id), 0, 'nothing is marked on a rejected scan');
  });

  test('a dispatch scan requires RECEIVED_AT_HQ status', async () => {
    const { barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 1 });
    await assert.rejects(() => scanGarment(barcodes[0], 'dispatch', uid()), /not ready to be dispatched/);
  });

  // --- 8. wrong role (authorization is in the controller) -------------------

  test('franchise-store user is rejected; super_admin and HQ-plant staff are allowed', async () => {
    // Ensure an HQ store exists so getHqStoreId resolves, and take its id.
    await makeStore({ hq: true });
    const hqId = await getHqStoreId();
    assert.ok(hqId, 'an HQ store should resolve');

    const franchise = await makeStore(); // not HQ
    const { barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 1 });

    const call = (user: any, barcode: string) => // eslint-disable-line @typescript-eslint/no-explicit-any
      new Promise<{ ok: boolean; err?: any; payload?: any }>((resolve) => { // eslint-disable-line @typescript-eslint/no-explicit-any
        const req = { user, body: { op: 'receive', barcode } };
        const res = { json: (payload: any) => resolve({ ok: true, payload }) }; // eslint-disable-line @typescript-eslint/no-explicit-any
        const next = (err: any) => resolve({ ok: false, err }); // eslint-disable-line @typescript-eslint/no-explicit-any
        void scanGarmentHandler(req, res, next);
      });

    const asFranchise = await call({ id: uid(), role: 'store_manager', storeId: franchise._id.toString(), permissions: [] }, barcodes[0]!);
    assert.equal(asFranchise.ok, false, 'franchise user is blocked');
    assert.equal(asFranchise.err?.statusCode, 403);
    assert.equal(await receivedCount((await Order.findOne({ 'lines.barcodeValue': barcodes[0] }))._id.toString()), 0);

    const asHqStaff = await call({ id: uid(), role: 'store_manager', storeId: hqId.toString(), permissions: ['manage_orders'] }, barcodes[0]!);
    assert.equal(asHqStaff.ok, true, 'HQ-plant staff may scan');
    assert.equal(asHqStaff.payload.scanned, 1);

    const { barcodes: b2 } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 1 });
    const asOwner = await call({ id: uid(), role: 'super_admin', storeId: null, permissions: [] }, b2[0]!);
    assert.equal(asOwner.ok, true, 'the super_admin owner may scan');
  });

  // --- 9. mixed challans ----------------------------------------------------

  test('a scan only counts toward its own challan, never the active one', async () => {
    const a = await seedOrder({ status: 'SENT_TO_HQ', pieces: 3 });
    const b = await seedOrder({ status: 'SENT_TO_HQ', pieces: 3 });
    await scanGarment(a.barcodes[0], 'receive', uid()); // start challan A
    const rb = await scanGarment(b.barcodes[0], 'receive', uid()); // scan a piece of B
    assert.equal(rb.orderId, b.id, 'the scan maps to B, not A');
    assert.equal(rb.scanned, 1);
    assert.equal(await receivedCount(a.id), 1, "A's count is untouched by B's scan");
    assert.equal(await receivedCount(b.id), 1);
  });

  // --- 10. per-piece + per-kg expected count --------------------------------

  test('expected count includes per-kg tracking garments, excludes the weight-charge line', async () => {
    const store = await makeStore();
    const t = tok();
    const b = [1, 2, 3, 4].map((i) => `${store.code}/25-26/${t}-0${i}`);
    const chargeLine = {
      lineType: 'charge',
      description: 'Wash & Fold - 2 kg @ ₹80/kg',
      service: 'laundry',
      garmentSeq: null,
      continuousNumber: null,
      barcodeValue: null,
      qty: 1,
      weightKg: 2,
      unitPrice: 16000,
      sacCode: '999712',
      gstRate: 0,
      lineTotal: 16000,
    };
    const { id } = await seedOrder({
      status: 'SENT_TO_HQ',
      pieces: 2, // two per-piece garments
      store,
      extraLines: [chargeLine, garment(b[2]!, 3, { lineTotal: 0 }), garment(b[3]!, 4, { lineTotal: 0 })], // two per-kg tracking garments
    });
    const o = await Order.findById(id);
    const g = o.lines.filter((l: any) => l.garmentSeq != null); // eslint-disable-line @typescript-eslint/no-explicit-any
    const firstBarcode = g[0].barcodeValue;
    const r = await scanGarment(firstBarcode, 'receive', uid());
    assert.equal(r.expected, 4, 'four garments (2 per-piece + 2 per-kg tracking), charge line excluded');
  });

  // --- 11. missing piece keeps the challan incomplete -----------------------

  test('a piece never scanned keeps the order incomplete with the right remaining', async () => {
    const { id, barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 3 });
    await scanGarment(barcodes[0], 'receive', uid());
    const r = await scanGarment(barcodes[1], 'receive', uid()); // one piece (barcodes[2]) never arrives
    assert.equal(r.complete, false);
    assert.equal(r.remaining, 1);
    const o = await Order.findById(id);
    assert.equal(o.status, 'SENT_TO_HQ', 'order stays incomplete — no premature advance');
  });

  // --- 12. retry after completion is idempotent -----------------------------

  test('re-scanning after completion is a no-op (no extra transition)', async () => {
    const { id, barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 1 });
    const first = await scanGarment(barcodes[0], 'receive', uid());
    assert.equal(first.complete, true);
    const retry = await scanGarment(barcodes[0], 'receive', uid());
    assert.equal(retry.duplicate, true);
    assert.equal(retry.status, 'RECEIVED_AT_HQ');
    assert.equal(await historyCount(id, 'RECEIVED_AT_HQ'), 1, 'still exactly one transition after a retry');
  });

  // --- auto mode: the order's status decides receive vs dispatch ------------

  test('auto receives a SENT_TO_HQ garment and dispatches a RECEIVED_AT_HQ one', async () => {
    const recv = await seedOrder({ status: 'SENT_TO_HQ', pieces: 2 });
    const r1 = await scanGarment(recv.barcodes[0], 'auto', uid());
    assert.equal(r1.op, 'receive');
    assert.equal(r1.scanned, 1);

    // Re-scanning piece 0 while order is still SENT_TO_HQ is a soft skip (receive), not dispatch
    const r1Skip = await scanGarment(recv.barcodes[0], 'auto', uid());
    assert.equal(r1Skip.op, 'receive');
    assert.equal(r1Skip.duplicate, true);

    const disp = await seedOrder({ status: 'RECEIVED_AT_HQ', pieces: 2 });
    const r2 = await scanGarment(disp.barcodes[0], 'auto', uid());
    assert.equal(r2.op, 'dispatch');
    assert.equal(r2.scanned, 1);
  });

  test('auto rejects a garment not at a receive/dispatch step', async () => {
    const { barcodes } = await seedOrder({ status: 'BOOKED', pieces: 1 });
    await assert.rejects(() => scanGarment(barcodes[0], 'auto', uid()), /not at a receive or dispatch step/);
  });

  // --- cooldown: accidental re-scan right after receiving must not dispatch ---

  test('auto dispatch is blocked within the receive→dispatch cooldown, allowed after', async () => {
    const { id, barcodes } = await seedOrder({ status: 'SENT_TO_HQ', pieces: 2 });
    // Receive both pieces → order RECEIVED_AT_HQ, receivedAtHqAt = now.
    await scanGarment(barcodes[0], 'receive', uid());
    await scanGarment(barcodes[1], 'receive', uid());
    assert.equal((await Order.findById(id)).status, 'RECEIVED_AT_HQ');

    // Immediate auto re-scan → treated as a receive-duplicate skip, NOT dispatch.
    const soon = await scanGarment(barcodes[0], 'auto', uid());
    assert.equal(soon.duplicate, true);
    assert.equal(soon.op, 'receive');
    assert.equal((await Order.findById(id)).status, 'RECEIVED_AT_HQ', 'no dispatch within cooldown');

    // Back-date the receive stamp past the cooldown → auto now dispatches.
    await Order.updateOne({ _id: id }, { $set: { 'lines.$[].receivedAtHqAt': new Date(Date.now() - 3 * 60 * 1000) } });
    await scanGarment(barcodes[0], 'auto', uid());
    const r = await scanGarment(barcodes[1], 'auto', uid());
    assert.equal(r.op, 'dispatch');
    assert.equal(r.complete, true);
    assert.equal((await Order.findById(id)).status, 'DISPATCHED_TO_STORE');
  });

  // --- store side: dispatched → delivered is the terminal step ---------------

  test('store advances DISPATCHED_TO_STORE → DELIVERED, and DELIVERED is terminal', async () => {
    const { id, store } = await seedOrder({ status: 'DISPATCHED_TO_STORE', pieces: 1 });
    const storeFilter = { storeId: store._id.toString() };
    const delivered = await advanceOrderStatus(id, storeFilter, 'DELIVERED', uid(), 'store_manager', {});
    assert.equal(delivered.status, 'DELIVERED');
    await assert.rejects(
      () => advanceOrderStatus(id, storeFilter, 'CLOSED', uid(), 'store_manager', {}),
      /Cannot move an order/,
    );
  });
});
