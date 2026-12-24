import type { QueryFilter } from 'mongoose';
import { Customer } from '../modules/customers/customers.model';
import { createAppNotification } from '../modules/notifications/appNotification.service';
import { Order, type OrderDoc, type OrderStatus } from '../modules/orders/orders.model';
import { Store } from '../modules/stores/stores.model';

/** Still-at-the-store states — an order in one of these past its ready date is running late. */
const NOT_YET_READY: OrderStatus[] = ['BOOKED', 'SENT_TO_HQ', 'RECEIVED_AT_HQ', 'IN_PROCESS', 'QC', 'DISPATCHED_TO_STORE'];

/**
 * Finds orders that have slipped past their promised-ready date and raises
 * one "order delayed" notification each (store-scoped, so the store's staff
 * and HQ both see it). Idempotent via delayNotifiedAt — an order is alerted
 * once, not on every scan.
 */
export async function scanForDelays(): Promise<number> {
  const now = new Date();
  const filter: QueryFilter<OrderDoc> = {
    status: { $in: NOT_YET_READY },
    expectedReadyAt: { $ne: null, $lt: now },
    delayNotifiedAt: null,
  };
  const overdue = await Order.find(filter).limit(200);

  for (const order of overdue) {
    // eslint-disable-next-line no-await-in-loop
    const [store, customer] = await Promise.all([
      Store.findById(order.storeId),
      Customer.findById(order.customerId),
    ]);
    // eslint-disable-next-line no-await-in-loop
    await createAppNotification({
      storeId: order.storeId,
      type: 'order_delayed',
      title: `Order delayed · ${store?.name ?? ''}`,
      message: `${order.orderRef} · ${customer?.name ?? ''} · past its ready date`,
      orderId: order._id,
    });
    order.delayNotifiedAt = now;
    // eslint-disable-next-line no-await-in-loop
    await order.save();
  }

  if (overdue.length > 0) {
    // eslint-disable-next-line no-console
    console.log(`[delayWatcher] raised ${overdue.length} delay alert(s)`);
  }
  return overdue.length;
}

/**
 * Starts the periodic scan and returns a stop function. Runs once shortly
 * after boot, then on the interval. AGENTS.md §11: the caller must invoke
 * the returned cleanup on shutdown so the timer never leaks.
 */
export function startDelayWatcher(intervalMs: number): () => void {
  const run = () => {
    scanForDelays().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[delayWatcher] scan failed:', err);
    });
  };

  const initial = setTimeout(run, 10_000);
  const timer = setInterval(run, intervalMs);

  return () => {
    clearTimeout(initial);
    clearInterval(timer);
  };
}
