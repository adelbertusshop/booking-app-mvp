import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('external advertisers must provide a bounded company name before checkout', async () => {
  const page = await read('../app/reklamy/page.tsx');
  const checkout = await read('../app/api/advertising/checkout/route.ts');
  assert.match(page, /Nazwa firmy reklamodawcy \(wymagana\)/);
  assert.match(page, /advertiserName: clientType === 'firma_zewnetrzna'/);
  assert.match(page, /advertiserName\.trim\(\)\.length < 2/);
  assert.match(checkout, /advertiserName\.length < 2 \|\| advertiserName\.length > 160/);
  assert.match(checkout, /p_advertiser_name: clientType === 'firma_zewnetrzna' \? advertiserName : null/);
  assert.doesNotMatch(checkout, /\.from\('ad_campaigns'\)[\s\S]{0,180}\.update\(\{ advertiser_name:/);
  assert.match(checkout, /advertiserName: clientType === 'firma_zewnetrzna' \? advertiserName : null/);
});

test('external advertiser name is available to moderation and public sponsored cards', async () => {
  const moderationApi = await read('../app/api/advertising/moderation/route.ts');
  const moderationUi = await read('../app/admin/reklamy/page.tsx');
  const publicApi = await read('../app/api/advertising/public/route.ts');
  const catalog = await read('../app/salony/page.tsx');
  const home = await read('../app/page.tsx');
  assert.match(moderationApi, /advertiser_name/);
  assert.match(moderationUi, /Nazwa firmy reklamodawcy/);
  assert.match(moderationUi, /campaign\.advertiser_name/);
  assert.match(publicApi, /advertiser_name/);
  assert.match(publicApi, /advertiserName: campaign\.advertiser_name/);
  const sharedPresentation = await read('../components/advertising/ExternalAdPresentation.tsx');
  assert.match(catalog, /ExternalAdCard/);
  assert.match(home, /ExternalAdCard/);
  assert.match(sharedPresentation, /Reklamodawca: \{ad\.advertiserName\}/);
});

test('database migration constrains external advertiser name length', async () => {
  const migration = await read('../supabase/migrations/20261220113348_advertising_external_advertiser_name.sql');
  const atomicMigration = await read('../supabase/migrations/20261220114601_lumar_advertiser_name_atomic.sql');
  assert.match(migration, /add column if not exists advertiser_name text/);
  assert.match(migration, /char_length\(btrim\(advertiser_name\)\) between 2 and 160/);
  assert.match(atomicMigration, /p_advertiser_name text/);
  assert.match(atomicMigration, /advertiser_name, duration_days, status/);
  assert.match(atomicMigration, /p_advertiser_name, p_duration_days, 'pending_payment'/);
  assert.match(atomicMigration, /char_length\(btrim\(p_advertiser_name\)\) not between 2 and 160/);
  assert.match(atomicMigration, /grant execute on function public\.lumar_create_advertising_order/);
});
