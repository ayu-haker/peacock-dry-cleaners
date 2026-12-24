import { connectDb, disconnectDb } from '../config/db';
import { Store } from '../modules/stores/stores.model';

/**
 * Marks a store as the HQ / central plant so it can never be deactivated or
 * deleted, and makes sure it's active. Run once against production to protect
 * your existing plant store.
 *
 *   npm run mark:hq            # protects store code NL01 (the default HQ code)
 *   npm run mark:hq -- NL01    # or name the code explicitly
 */
async function main(): Promise<void> {
  const code = (process.env.HQ_CODE ?? process.argv[2] ?? 'NL01').trim().toUpperCase();
  await connectDb();

  const store = await Store.findOne({ code });
  if (!store) {
    // eslint-disable-next-line no-console
    console.error(`[mark:hq] no store with code ${code}. Existing codes: ${(await Store.find().select('code')).map((s) => s.code).join(', ') || 'none'}`);
    await disconnectDb();
    process.exit(1);
  }

  // Direct update so the "can't deactivate HQ" save-hook doesn't block
  // re-activating a plant that was accidentally deactivated earlier.
  await Store.updateOne(
    { _id: store._id },
    { $set: { isHeadquarters: true, isActive: true, 'subscription.status': 'active', 'subscription.revokedAt': null, 'subscription.revokedBy': null } },
  );

  // eslint-disable-next-line no-console
  console.log(`[mark:hq] ✓ ${store.name} (${code}) is now the protected HQ — active, and cannot be deactivated or deleted.`);
  await disconnectDb();
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[mark:hq] failed:', err);
  process.exit(1);
});
