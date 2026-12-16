import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('retention migration creates a protected daily aggregate table', async () => {
  const migration = await read('../supabase/migrations/20261216121254_lumar_advertising_event_retention.sql');
  const dedupeMigration = await read('../supabase/migrations/20261216121240_lumar_advertising_event_deduplication.sql');
  assert.match(dedupeMigration, /add column visitor_hash text null/i);
  assert.match(migration, /create table public\.ad_event_daily_stats/i);
  assert.match(migration, /primary key \(campaign_id, event_date\)/i);
  assert.match(migration, /alter table public\.ad_event_daily_stats enable row level security/i);
  assert.match(migration, /revoke all on table public\.ad_event_daily_stats from public, anon, authenticated/i);
  assert.match(migration, /grant all on table public\.ad_event_daily_stats to service_role/i);
});

test('retention archives before deleting and serializes overlapping runs', async () => {
  const migration = await read('../supabase/migrations/20261216121254_lumar_advertising_event_retention.sql');
  const lock = migration.indexOf('pg_advisory_xact_lock');
  const archive = migration.indexOf('insert into public.ad_event_daily_stats');
  const removeEvents = migration.indexOf('delete from public.ad_events');
  assert.ok(lock >= 0 && lock < archive);
  assert.ok(archive >= 0 && removeEvents > archive);
  assert.match(migration, /interval '90 days'/i);
  assert.match(migration, /on conflict \(campaign_id, event_date\) do update/i);
  assert.match(migration, /get diagnostics v_archived_events = row_count/i);
});

test('daily aggregates expire 12 months after the campaign ends', async () => {
  const migration = await read('../supabase/migrations/20261216121254_lumar_advertising_event_retention.sql');
  assert.match(migration, /c\.ends_at < v_now - interval '12 months'/i);
  assert.match(migration, /get diagnostics v_deleted_daily_aggregates = row_count/i);
});

test('advertiser metrics combine live events and archived daily aggregates', async () => {
  const migration = await read('../supabase/migrations/20261216121254_lumar_advertising_event_retention.sql');
  const statsFunction = migration.slice(
    migration.indexOf('create or replace function public.lumar_advertising_event_stats'),
    migration.indexOf('create or replace function public.lumar_archive_advertising_events'),
  );
  assert.match(statsFunction, /from public\.ad_events/i);
  assert.match(statsFunction, /union all/i);
  assert.match(statsFunction, /from public\.ad_event_daily_stats/i);
  assert.match(statsFunction, /sum\(t\.impressions\)/i);
  assert.match(statsFunction, /sum\(t\.clicks\)/i);
  assert.match(statsFunction, /revoke all on function public\.lumar_advertising_event_stats\(uuid\[\]\) from public, anon, authenticated/i);
});

test('retention endpoint is authenticated, disabled by default, and calls only the archive RPC', async () => {
  const route = await read('../app/api/advertising/retention/route.ts');
  assert.match(route, /timingSafeEqual/);
  assert.match(route, /process\.env\.LUMAR_ADVERTISING_RETENTION_ENABLED !== 'true'/);
  assert.match(route, /rpc\('lumar_archive_advertising_events'\)/);
  assert.match(route, /status: 401/);
  assert.match(route, /status: 503/);
});

test('daily retention cron is registered without enabling the runtime flag', async () => {
  const config = JSON.parse(await read('../vercel.json'));
  assert.ok(config.crons.some((cron) =>
    cron.path === '/api/advertising/retention' && cron.schedule === '17 3 * * *'
  ));
  const route = await read('../app/api/advertising/retention/route.ts');
  assert.match(route, /retention_disabled/);
});

test('privacy notice explains pseudonymous advertising measurement and retention', async () => {
  const policy = await read('../app/polityka-prywatnosci/page.tsx');
  assert.match(policy, /pseudonimizowan/i);
  assert.match(policy, /we własnych celach[\s\S]*pomiaru zdarzeń reklamowych/i);
  assert.match(policy, /90 dni/i);
  assert.match(policy, /12 miesięcy/i);
  assert.match(policy, /uzasadniony interes/i);
  assert.doesNotMatch(policy, /nie prowadzimy behawioralnego śledzenia użytkowników/i);
});
