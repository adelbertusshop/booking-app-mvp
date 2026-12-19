import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('external businesses receive partner-card copy instead of salon-profile promises', async () => {
  const catalog = await readFile(
    new URL('../lib/advertising/catalog.ts', import.meta.url),
    'utf8',
  );

  assert.match(catalog, /Reklama partnera w katalogu LUMAR/);
  assert.match(catalog, /Wyróżniona reklama firmy w katalogu/);
  assert.match(catalog, /Nie wymaga profilu salonu/);
  assert.match(catalog, /bez tworzenia fikcyjnego profilu salonu/);
});

test('external partner placements are labeled clearly in the public salon catalog', async () => {
  const page = await readFile(
    new URL('../app/salony/page.tsx', import.meta.url),
    'utf8',
  );

  assert.match(page, /Partner LUMAR · reklama sponsorowana/);
  assert.match(page, /Odwiedź stronę partnera/);
});

test('sponsored carousel uses horizontal snap scrolling and accessible controls', async () => {
  const component = await readFile(
    new URL('../components/advertising/SponsoredCarousel.tsx', import.meta.url),
    'utf8',
  );
  const home = await readFile(
    new URL('../app/page.tsx', import.meta.url),
    'utf8',
  );

  assert.match(component, /overflow-x-auto/);
  assert.match(component, /snap-x snap-mandatory/);
  assert.match(component, /aria-roledescription="karuzela"/);
  assert.match(component, /aria-label="Poprzednie reklamy"/);
  assert.match(component, /aria-label="Następne reklamy"/);
  assert.match(home, /<SponsoredCarousel ads=\{carouselAds\} \/>/);
  assert.doesNotMatch(home, /grid gap-4 md:grid-cols-2[\s\S]*carouselAds\.map/);
});
