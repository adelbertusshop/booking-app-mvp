import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('public event route uses a trusted Vercel IP fingerprint and the database unique constraint', async () => {
  const route = await read('../app/api/advertising/events/route.ts');
  assert.match(route, /createAdvertisingEventDeduplication/);
  assert.match(route, /visitor_hash: deduplication\.visitorHash/);
  assert.match(route, /dedupe_bucket: deduplication\.dedupeBucket/);
  assert.match(route, /error\?\.code === '23505'/);
  assert.match(route, /status: 202/);
});

test('deduplication migration is additive and uses a partial unique index', async () => {
  const migration = await read('../supabase/migrations/20261216121240_lumar_advertising_event_deduplication.sql');
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);
  assert.match(migration, /add column visitor_hash text null/i);
  assert.match(migration, /add column dedupe_bucket timestamptz null/i);
  assert.match(migration, /create unique index ad_events_dedupe_unique_idx/i);
  assert.match(migration, /where visitor_hash is not null and dedupe_bucket is not null/i);
  assert.doesNotMatch(migration, /drop table|delete from public\.ad_events|truncate/i);
});

test('privacy-minimizing helper never returns or stores the raw IP address', async () => {
  const helper = await read('../lib/advertising/event-dedupe.mjs');
  assert.match(helper, /request\.headers\.get\('x-real-ip'\)/);
  assert.match(helper, /createHmac\('sha256'/);
  assert.match(helper, /\.digest\('hex'\)/);
  assert.doesNotMatch(helper, /return\s*\{[^}]*\bip\b/s);
});
