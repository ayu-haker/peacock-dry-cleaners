import crypto from 'node:crypto';
import { connectDb, disconnectDb } from '../config/db';
import { Store } from '../modules/stores/stores.model';
import { hashPassword } from '../modules/users/users.service';
import { User } from '../modules/users/users.model';

/**
 * Local-dev only: seeds one HQ store + one super_admin so the clickable
 * prototype has something to log in with. Not for staging/production use.
 */
async function seed(): Promise<void> {
  await connectDb();

  const existingAdmin = await User.findOne({ role: 'super_admin' });
  if (existingAdmin) {
    // eslint-disable-next-line no-console
    console.log(`[seed] super_admin already exists (${existingAdmin.email}) — nothing to do.`);
    await disconnectDb();
    return;
  }

  let hqStore = await Store.findOne({ isHeadquarters: true });
  if (!hqStore) {
    hqStore = await Store.create({
      name: 'Peacock Dry Cleaners — Kursi Road HQ',
      code: 'LKO01',
      gstin: '09AAAAA0000A1Z5',
      address: {
        line1: 'Near Gayatri Mandir, Kursi Road, Tedhi Pulia / Jankipuram',
        city: 'Lucknow',
        state: 'Uttar Pradesh',
        pincode: '226021',
      },
      phone: '+917234081371',
      isHeadquarters: true,
    });
  }

  const devPassword = crypto.randomBytes(9).toString('base64url');
  const passwordHash = await hashPassword(devPassword);

  const admin = await User.create({
    name: 'HQ Admin',
    email: 'admin@example.com',
    phone: '+919999999999',
    passwordHash,
    role: 'super_admin',
    storeId: null,
  });

  // eslint-disable-next-line no-console
  console.log('[seed] created super_admin:');
  // eslint-disable-next-line no-console
  console.log(`  email:    ${admin.email}`);
  // eslint-disable-next-line no-console
  console.log(`  password: ${devPassword}`);
  // eslint-disable-next-line no-console
  console.log(`[seed] store: ${hqStore.name} (${hqStore.code})`);

  await disconnectDb();
}

seed().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[seed] failed:', err);
  process.exit(1);
});
