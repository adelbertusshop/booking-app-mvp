import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const route = await readFile(
  new URL('../app/api/advertising/orders/route.ts', import.meta.url),
  'utf8',
);

test('orders route opts out of the Next.js Data Cache for its Supabase requests', () => {
  // In Next 14.2 a GET-only route handler with `dynamic = "force-dynamic"` still caches
  // fetch() calls (PostgREST and auth getUser) unless fetchCache/revalidate says otherwise.
  assert.match(route, /^export const fetchCache = 'force-no-store';$/m);
});

test('orders route keeps dynamic rendering and no-store responses', () => {
  assert.match(route, /^export const dynamic = 'force-dynamic';$/m);
  assert.match(route, /export async function GET\(/);
  const noStoreResponses = route.match(/'Cache-Control': 'no-store'/g) ?? [];
  assert.ok(noStoreResponses.length >= 3, 'success and error responses must stay no-store');
});

test('orders route keeps the per-user filter and newest-first ordering', () => {
  assert.match(route, /\.eq\('advertiser_user_id', userId\)/);
  assert.match(route, /\.order\('created_at', \{ ascending: false \}\)/);
  assert.match(route, /\.range\(0, 49\)/);
});
