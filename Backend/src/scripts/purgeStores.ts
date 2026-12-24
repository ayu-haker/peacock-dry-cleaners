/**
 * purgeStores — permanently delete one or more stores AND all their data
 * (orders, revenue, customers, payments, wallet, invoices, packages,
 * notifications, audit, sequence counters, and the store's staff logins).
 *
 * Built for removing demo/test stores from production. It is deliberately
 * cautious:
 *   • You must NAME the exact store codes — there is no "delete everything".
 *   • The HQ / plant store (isHeadquarters or code NL01) can NEVER be purged.
 *   • super_admin users are never deleted, even if scoped to a purged store.
 *   • Dry-run is the default; it only deletes with --yes.
 *   • Before deleting, it writes a full JSON backup of everything it will remove.
 *
 * Usage (run from Backend/):
 *   npm run stores:purge                      # list every store + its data counts
 *   npm run stores:purge -- --codes NL05,NL06 # DRY RUN: show exactly what would go
 *   npm run stores:purge -- --codes NL05,NL06 --yes   # back up, then delete
 */
import dns from 'node:dns';
import fs from 'node:fs';
import path from 'node:path';
import mongoose, { Types } from 'mongoose';
import { connectDb, disconnectDb } from '../config/db';

// Atlas uses a mongodb+srv:// URI, which needs a DNS SRV lookup. Some networks'
// DNS resolvers refuse that (querySrv ECONNREFUSED). Force a public resolver +
// IPv4 so this ops script connects from any laptop. (Scripts only — not the app.)
dns.setDefaultResultOrder('ipv4first');
try {
  dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
} catch {
  /* ignore — fall back to the system resolver */
}
import { Store, isHqStore } from '../modules/stores/stores.model';
import { Order } from '../modules/orders/orders.model';
import { Customer } from '../modules/customers/customers.model';
import { User } from '../modules/users/users.model';
import { Invoice } from '../modules/invoices/invoices.model';
import { Payment } from '../modules/payments/payments.model';
import { WalletTxn } from '../modules/wallet/walletTxn.model';
import { Package, PackageRedemption } from '../modules/packages/packages.model';
import { AppNotification } from '../modules/notifications/appNotification.model';
import { Notification } from '../modules/notifications/notifications.model';
import { AuditLog } from '../modules/audit/audit.model';

/* eslint-disable no-console */

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const hasFlag = (name: string): boolean => process.argv.includes(`--${name}`);

// Child collections keyed by storeId, deleted before the store itself.
// users and counters are handled specially (super_admin guard / key match).
const CHILD_MODELS = [
  { name: 'payments', model: Payment },
  { name: 'walletTxns', model: WalletTxn },
  { name: 'invoices', model: Invoice },
  { name: 'packageRedemptions', model: PackageRedemption },
  { name: 'packages', model: Package },
  { name: 'appNotifications', model: AppNotification },
  { name: 'notifications', model: Notification },
  { name: 'auditLogs', model: AuditLog },
  { name: 'orders', model: Order },
  { name: 'customers', model: Customer },
] as const;

async function listStores(): Promise<void> {
  const stores = await Store.find().sort({ code: 1 }).lean();
  console.log(`\n${stores.length} store(s):\n`);
  for (const s of stores) {
    const sid = s._id as Types.ObjectId;
    const [orders, customers, users, rev] = await Promise.all([
      Order.countDocuments({ storeId: sid }),
      Customer.countDocuments({ storeId: sid }),
      User.countDocuments({ storeId: sid }),
      Order.aggregate<{ t: number }>([
        { $match: { storeId: sid, status: { $ne: 'CANCELLED' } } },
        { $group: { _id: null, t: { $sum: '$total' } } },
      ]),
    ]);
    const hq = isHqStore(s) ? '  [HQ/plant — PROTECTED]' : '';
    console.log(
      `  ${s.code.padEnd(6)} ${String(s.name).slice(0, 28).padEnd(30)} ` +
        `orders:${String(orders).padStart(4)}  customers:${String(customers).padStart(4)}  ` +
        `users:${String(users).padStart(3)}  revenue:₹${(rev[0]?.t ?? 0) / 100}${hq}`,
    );
  }
  console.log('\nTo preview a purge:   npm run stores:purge -- --codes CODE1,CODE2');
}

async function countsFor(storeId: Types.ObjectId): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const { name, model } of CHILD_MODELS) {
    // eslint-disable-next-line no-await-in-loop
    out[name] = await (model as mongoose.Model<unknown>).countDocuments({ storeId });
  }
  out['staffUsers'] = await User.countDocuments({ storeId, role: { $ne: 'super_admin' } });
  out['superAdminsSkipped'] = await User.countDocuments({ storeId, role: 'super_admin' });
  out['counters'] = await mongoose.connection
    .collection('counters')
    .countDocuments({ _id: new RegExp(storeId.toHexString()) } as Record<string, unknown>);
  return out;
}

async function backup(storeDoc: unknown, storeId: Types.ObjectId): Promise<string> {
  const data: Record<string, unknown> = { store: storeDoc };
  for (const { name, model } of CHILD_MODELS) {
    // eslint-disable-next-line no-await-in-loop
    data[name] = await (model as mongoose.Model<unknown>).find({ storeId }).lean();
  }
  data['users'] = await User.find({ storeId }).lean(); // includes any super_admin (kept, for the record)
  data['counters'] = await mongoose.connection
    .collection('counters')
    .find({ _id: new RegExp(storeId.toHexString()) } as Record<string, unknown>)
    .toArray();
  const dir = path.resolve(process.cwd(), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `purge-${(storeDoc as { code?: string }).code ?? storeId}-${Date.now()}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  return file;
}

async function main(): Promise<void> {
  await connectDb();

  const codesArg = arg('codes');
  if (!codesArg) {
    await listStores();
    await disconnectDb();
    return;
  }

  const execute = hasFlag('yes');
  const codes = codesArg.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  const stores = await Store.find({ code: { $in: codes } });
  const found = new Set(stores.map((s) => s.code.toUpperCase()));
  const missing = codes.filter((c) => !found.has(c));
  if (missing.length) {
    console.error(`\n✖ No store with code: ${missing.join(', ')} — aborting (nothing deleted).`);
    await disconnectDb();
    process.exit(1);
  }

  // HARD GUARD: never purge the HQ / plant store.
  const hq = stores.filter((s) => isHqStore(s));
  if (hq.length) {
    console.error(`\n✖ ${hq.map((s) => s.code).join(', ')} is the HQ / plant store and is PROTECTED — aborting. Nothing deleted.`);
    await disconnectDb();
    process.exit(1);
  }

  console.log(`\n${execute ? '⚠ EXECUTE' : 'DRY RUN'} — purge ${stores.length} store(s): ${stores.map((s) => s.code).join(', ')}\n`);

  for (const store of stores) {
    const sid = store._id as Types.ObjectId;
    const counts = await countsFor(sid);
    console.log(`  ${store.code} — ${store.name}`);
    for (const [k, v] of Object.entries(counts)) if (v) console.log(`      ${k}: ${v}`);

    if (!execute) continue;

    const file = await backup(store.toObject(), sid);
    console.log(`      backup → ${file}`);
    for (const { model } of CHILD_MODELS) {
      // eslint-disable-next-line no-await-in-loop
      await (model as mongoose.Model<unknown>).deleteMany({ storeId: sid });
    }
    await User.deleteMany({ storeId: sid, role: { $ne: 'super_admin' } }); // keep super_admins
    await mongoose.connection.collection('counters').deleteMany({ _id: new RegExp(sid.toHexString()) } as Record<string, unknown>);
    await Store.deleteOne({ _id: sid }); // pre-delete hook double-checks it isn't HQ
    console.log(`      ✔ purged ${store.code}`);
  }

  if (!execute) {
    console.log('\nNothing was deleted (dry run). Re-run with --yes to back up and delete.');
  } else {
    console.log('\n✔ Done. Backups are in Backend/backups/ — keep them until you have confirmed the result.');
  }
  await disconnectDb();
}

main().catch((e) => {
  console.error('[purgeStores] failed:', e);
  process.exit(1);
});
