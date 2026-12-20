import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('external advertising demo is restricted to Vercel Preview', async () => {
  const page = await read('../app/preview/advertising-demo/page.tsx');
  assert.match(page, /process\.env\.VERCEL_ENV !== 'preview'/);
  assert.match(page, /notFound\(\)/);
  assert.match(page, /robots: \{ index: false, follow: false \}/);
});

test('external advertising demo uses only hardcoded fixtures and shared presentation components', async () => {
  const page = await read('../app/preview/advertising-demo/page.tsx');
  assert.match(page, /ExternalAdCard/);
  assert.match(page, /ExternalAdCarousel/);
  assert.match(page, /Testowa Firma LUMAR/);
  assert.match(page, /Przykładowa Marka/);
  assert.match(page, /demo-advertising-creative\.svg/);
  assert.doesNotMatch(page, /fetch\s*\(/);
  assert.doesNotMatch(page, /createClient|supabase/);
});

test('shared external ad presentation has no automatic analytics requests', async () => {
  const component = await read('../components/advertising/ExternalAdPresentation.tsx');
  assert.match(component, /Reklamodawca:/);
  assert.match(component, /scrollBy/);
  assert.doesNotMatch(component, /fetch\s*\(/);
});

test('external ad cards use consistent responsive creative sizing and tolerate missing images', async () => {
  const component = await read('../components/advertising/ExternalAdPresentation.tsx');
  assert.match(component, /aspect-video/);
  assert.match(component, /object-cover object-center/);
  assert.match(component, /md:w-60/);
  assert.match(component, /loading="lazy"/);
  assert.match(component, /onError=\{\(\) => setImageFailed\(true\)\}/);
  assert.match(component, /\{ad\.imageUrl && !imageFailed &&/);
  assert.match(component, /\{ad\.imageUrl &&/);
  const demoCreative = await read('../public/demo-advertising-creative.svg');
  assert.match(demoCreative, /width="1200" height="675"/);
});
