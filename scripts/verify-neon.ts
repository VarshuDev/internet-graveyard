import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { graveyardDb } from '../lib/db';
import { getDb } from '../lib/db/neon';
import { entities, epitaphs, userSubmissions } from '../lib/db/schema';

async function verify() {
  console.log('1. Checking Neon Postgres stats...');
  const stats = await graveyardDb.getStats();
  console.log('   Stats:', stats);
  assert.ok(stats.total_archived >= 1027, `Expected >= 1027 archived entities, got ${stats.total_archived}`);

  console.log('2. Checking single entity lookup (vine)...');
  const vine = await graveyardDb.getEntityBySlug('vine');
  assert.ok(vine, 'Vine entity not found in Neon');
  assert.equal(vine.slug, 'vine');

  console.log('3. Testing atomic candle increment and restore on vine...');
  const initialCandles = vine.candle_count;
  const incrementedCandles = await graveyardDb.lightCandle('vine');
  assert.equal(incrementedCandles, initialCandles + 1, 'Candle increment mismatch');

  // Restore exact initial count
  const db = getDb();
  await db
    .update(entities)
    .set({ candle_count: initialCandles })
    .where(eq(entities.slug, 'vine'));

  console.log('4. Testing offerings tally read...');
  const offerings = await graveyardDb.getOfferings('vine');
  assert.ok(offerings.candles >= 0, 'Invalid offerings candles count');

  console.log('5. Testing epitaph creation + heart increment + cleanup...');
  const testEp = await graveyardDb.addEpitaph('vine', {
    author_name: 'Neon Verification Bot',
    content: 'Automated persistence verification ping.',
    years_used: '2013-2016',
  });
  assert.ok(testEp, 'Failed to create test epitaph');
  const nextHearts = await graveyardDb.heartEpitaph('vine', testEp.id);
  assert.equal(nextHearts, 2, 'Heart increment mismatch');

  // Clean up test epitaph and restore candle count added by addEpitaph
  await db.delete(epitaphs).where(eq(epitaphs.id, testEp.id));
  await db
    .update(entities)
    .set({ candle_count: initialCandles })
    .where(eq(entities.slug, 'vine'));

  console.log('6. Testing user submission + /bot status update + cleanup...');
  const sub = await graveyardDb.submitCandidate({
    service_name: 'Neon Test Service',
    url: 'https://example-neon-verify.invalid',
    what_happened: 'Automated integration verification check.',
    sources: 'Verification script',
  });
  assert.equal(sub.status, 'PENDING');
  const updated = await graveyardDb.updateSubmissionStatus(sub.id, 'APPROVED');
  assert.equal(updated, true);
  await db.delete(userSubmissions).where(eq(userSubmissions.id, sub.id));

  console.log('All Neon Postgres persistence checks passed!');
}

verify()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Verification failed:', err);
    process.exit(1);
  });
