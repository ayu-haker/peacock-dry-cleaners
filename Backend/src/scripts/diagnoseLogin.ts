import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../config/db';
import { User } from '../modules/users/users.model';

/**
 * READ-ONLY login diagnostic. Connects with the current MONGODB_URI and reports
 * which database it reached and which user accounts exist — so a "login worked,
 * then broke" problem can be pinpointed (wrong/empty DB, deactivated account,
 * missing user). Changes nothing.
 *
 *   npm run diagnose:login
 *
 * Run it with the SAME environment the live server uses (same .env /
 * MONGODB_URI) so you see exactly what the live app sees.
 */
async function main(): Promise<void> {
  await connectDb();
  const conn = mongoose.connection;
  // eslint-disable-next-line no-console
  console.log('--- Login diagnostic (read-only) ---');
  // eslint-disable-next-line no-console
  console.log(`Connected host : ${conn.host}`);
  // eslint-disable-next-line no-console
  console.log(`Database name  : ${conn.name}   <-- the app only sees users in THIS db`);

  const total = await User.countDocuments({});
  // eslint-disable-next-line no-console
  console.log(`Total users    : ${total}`);

  const users = await User.find({})
    .select('email role isActive lastLoginAt updatedAt')
    .sort({ role: 1, email: 1 });

  if (users.length === 0) {
    // eslint-disable-next-line no-console
    console.log('\n⚠  No users in this database — the live server is pointed at an EMPTY/WRONG db.');
  } else {
    // eslint-disable-next-line no-console
    console.log('\nAccounts (email · role · active · lastLogin · lastUpdated):');
    for (const u of users) {
      const last = u.lastLoginAt ? new Date(u.lastLoginAt).toISOString() : 'never';
      const upd = u.updatedAt ? new Date(u.updatedAt as unknown as string).toISOString() : '—';
      // eslint-disable-next-line no-console
      console.log(`  ${u.email}  ·  ${u.role}  ·  ${u.isActive ? 'ACTIVE' : 'INACTIVE'}  ·  login:${last}  ·  updated:${upd}`);
    }
    // eslint-disable-next-line no-console
    console.log('\nReading it: if your admin email is missing → wrong/empty db. If it shows');
    // eslint-disable-next-line no-console
    console.log('INACTIVE → it was deactivated. "updated" is when its password last changed.');
  }

  await disconnectDb();
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[diagnose:login] failed to connect — check MONGODB_URI / network access:', err);
  process.exit(1);
});
