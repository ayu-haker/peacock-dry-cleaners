/**
 * One-time migration: remaps any orders left in the PRE-Phase-2 status
 * vocabulary to the new hub-and-spoke statuses. Safe to run more than once
 * (only touches documents still using an old value). Run once before go-live
 * if you created orders before Phase 2; a no-op if you didn't.
 *
 *   npx tsx src/scripts/migrateStatuses.ts
 */
import { connectDb, disconnectDb } from '../config/db';
import { Order } from '../modules/orders/orders.model';

// old status -> new status
const MAP: Record<string, string> = {
  RECEIVED: 'RECEIVED_AT_HQ',
  READY: 'READY_AT_STORE',
  OUT_FOR_DELIVERY: 'READY_AT_STORE',
};

async function migrate(): Promise<void> {
  await connectDb();
  let orders = 0;
  let historyEntries = 0;

  for (const [from, to] of Object.entries(MAP)) {
    // Old status values are no longer in the OrderStatus enum, so these filters
    // are intentionally loosely typed.
    const byStatus = { status: from } as Record<string, unknown>;
    const byHistory = { 'statusHistory.status': from } as Record<string, unknown>;
    const r = await Order.updateMany(byStatus, { $set: { status: to } } as Record<string, unknown>);
    orders += r.modifiedCount;
    // statusHistory entries use the array-filter operator to rewrite in place.
    const h = await Order.updateMany(
      byHistory,
      { $set: { 'statusHistory.$[e].status': to } } as Record<string, unknown>,
      { arrayFilters: [{ 'e.status': from }] },
    );
    historyEntries += h.modifiedCount;
  }

  // eslint-disable-next-line no-console
  console.log(`[migrate:statuses] remapped ${orders} order statuses, ${historyEntries} orders' history.`);
  await disconnectDb();
}

migrate().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[migrate:statuses] failed:', err);
  process.exit(1);
});
