import { connectDb, disconnectDb } from '../config/db';
import { customerCounterKey, nextSequence } from '../utils/counter';
import { Customer } from '../modules/customers/customers.model';
import { Store } from '../modules/stores/stores.model';

/**
 * One-off: assigns a customerCode to any customer created before that field
 * existed. Safe to re-run — only touches documents missing the field.
 */
async function backfill(): Promise<void> {
  await connectDb();

  const customers = await Customer.find({ customerCode: { $exists: false } }).sort({ createdAt: 1 });
  let updated = 0;

  for (const customer of customers) {
    const store = await Store.findById(customer.storeId);
    if (!store) continue;

    const seq = await nextSequence(customerCounterKey(customer.storeId.toString()));
    customer.customerCode = `${store.code}-C${String(seq).padStart(5, '0')}`;
    await customer.save();
    updated += 1;
  }

  // eslint-disable-next-line no-console
  console.log(`[backfill:customer-codes] updated ${updated} customer(s).`);

  await disconnectDb();
}

backfill().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[backfill:customer-codes] failed:', err);
  process.exit(1);
});
