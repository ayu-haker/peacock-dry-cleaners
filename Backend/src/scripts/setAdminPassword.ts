import argon2 from 'argon2';
import { connectDb, disconnectDb } from '../config/db';
import { User } from '../modules/users/users.model';

/**
 * Create-or-reset the HQ admin login — the "break glass" tool for when nobody
 * can log in (fresh production DB, forgotten admin password, wrong DB seeded).
 * Runs against whatever MONGODB_URI is in the environment / .env, so point it
 * at PRODUCTION to fix a production login.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-strong-pass' npm run admin:set
 *   # or:  npm run admin:set -- you@example.com 'a-strong-pass'
 *
 * It also prints what users already exist, so you can see whether the DB was
 * seeded at all / under which emails.
 */
async function main(): Promise<void> {
  const email = (process.env.ADMIN_EMAIL ?? process.argv[2] ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? process.argv[3] ?? '';

  if (!email || !password) {
    // eslint-disable-next-line no-console
    console.error("Usage: ADMIN_EMAIL=you@x.com ADMIN_PASSWORD='secret' npm run admin:set");
    process.exit(1);
  }
  if (password.length < 8) {
    // eslint-disable-next-line no-console
    console.error('[admin:set] password must be at least 8 characters.');
    process.exit(1);
  }

  await connectDb();

  // --- Diagnosis: what's actually in this database? ---
  const total = await User.countDocuments({});
  const admins = await User.find({ role: 'super_admin' }).select('email isActive');
  // eslint-disable-next-line no-console
  console.log(`[admin:set] connected. users in DB: ${total}`);
  // eslint-disable-next-line no-console
  console.log(
    `[admin:set] existing super_admins: ${
      admins.map((a) => `${a.email}${a.isActive ? '' : ' (INACTIVE)'}`).join(', ') || 'NONE'
    }`,
  );

  const passwordHash = await argon2.hash(password);
  const existing = await User.findOne({ email });

  if (existing) {
    existing.passwordHash = passwordHash;
    existing.role = 'super_admin';
    existing.isActive = true;
    await existing.save();
    // eslint-disable-next-line no-console
    console.log(`[admin:set] ✓ reset password + ensured active HQ admin: ${email}`);
  } else {
    await User.create({
      name: 'HQ Admin',
      email,
      phone: '+910000000000',
      passwordHash,
      role: 'super_admin',
      storeId: null,
      isActive: true,
    });
    // eslint-disable-next-line no-console
    console.log(`[admin:set] ✓ created new HQ admin: ${email}`);
  }

  // eslint-disable-next-line no-console
  console.log('[admin:set] done — log in with that email + the password you set.');
  await disconnectDb();
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[admin:set] failed:', err);
  process.exit(1);
});
