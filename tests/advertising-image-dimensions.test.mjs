import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readImageDimensions, validateImageDimensions } from '../lib/advertising/image-dimensions.mjs';

function png(width, height) {
  const bytes = new Uint8Array(24);
  bytes.set([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a], 0);
  bytes.set([0x00,0x00,0x00,0x0d,0x49,0x48,0x44,0x52], 8);
  bytes[16] = (width >>> 24) & 0xff;
  bytes[17] = (width >>> 16) & 0xff;
  bytes[18] = (width >>> 8) & 0xff;
  bytes[19] = width & 0xff;
  bytes[20] = (height >>> 24) & 0xff;
  bytes[21] = (height >>> 16) & 0xff;
  bytes[22] = (height >>> 8) & 0xff;
  bytes[23] = height & 0xff;
  return bytes;
}

function jpeg(width, height) {
  return new Uint8Array([
    0xff,0xd8,
    0xff,0xc0, 0x00,0x11, 0x08,
    (height >>> 8) & 0xff, height & 0xff,
    (width >>> 8) & 0xff, width & 0xff,
    0x03, 0x01,0x11,0x00, 0x02,0x11,0x00, 0x03,0x11,0x00,
    0xff,0xd9,
  ]);
}

function webpVp8x(width, height) {
  const bytes = new Uint8Array(30);
  bytes.set([...Buffer.from('RIFF')], 0);
  bytes.set([...Buffer.from('WEBP')], 8);
  bytes.set([...Buffer.from('VP8X')], 12);
  const w = width - 1, h = height - 1;
  bytes[24] = w & 0xff; bytes[25] = (w >>> 8) & 0xff; bytes[26] = (w >>> 16) & 0xff;
  bytes[27] = h & 0xff; bytes[28] = (h >>> 8) & 0xff; bytes[29] = (h >>> 16) & 0xff;
  return bytes;
}

test('reads dimensions from PNG, JPEG and WebP headers', () => {
  assert.deepEqual(readImageDimensions(png(1200, 675)), { width: 1200, height: 675 });
  assert.deepEqual(readImageDimensions(jpeg(1600, 900)), { width: 1600, height: 900 });
  assert.deepEqual(readImageDimensions(webpVp8x(1200, 675)), { width: 1200, height: 675 });
});

test('rejects malformed or truncated image headers', () => {
  assert.equal(readImageDimensions(new Uint8Array([0x89,0x50,0x4e,0x47])), null);
  assert.equal(readImageDimensions(new Uint8Array([0xff,0xd8,0xff,0xc0,0x00])), null);
  assert.equal(readImageDimensions(new Uint8Array([1,2,3,4])), null);
});

test('enforces minimum creative dimensions', () => {
  assert.deepEqual(validateImageDimensions({ width: 599, height: 675 }), {
    valid: false, reason: 'too_small', width: 599, height: 675,
  });
  assert.deepEqual(validateImageDimensions({ width: 1200, height: 337 }), {
    valid: false, reason: 'too_small', width: 1200, height: 337,
  });
  assert.deepEqual(validateImageDimensions({ width: 600, height: 338 }), {
    valid: true, width: 600, height: 338,
  });
});

test('rejects extreme dimensions and excessive pixel counts', () => {
  assert.equal(validateImageDimensions({ width: 8001, height: 675 }).reason, 'too_large');
  assert.equal(validateImageDimensions({ width: 8000, height: 8000 }).reason, 'too_large');
});

test('upload route validates real image dimensions after signature and MIME checks', async () => {
  const route = await readFile(new URL('../app/api/advertising/upload/route.ts', import.meta.url), 'utf8');
  assert.match(route, /readImageDimensions\(bytes\)/);
  assert.match(route, /validateImageDimensions\(dimensions\)/);
  assert.match(route, /Minimalny rozmiar to 600 × 338 px/);
  assert.match(route, /40 megapikseli/);
  assert.match(route, /Dozwolone są prawidłowe pliki JPG, PNG lub WEBP/);
});

test('advertiser page previews and validates creative dimensions before upload', async () => {
  const page = await readFile(new URL('../app/reklamy/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /createImageBitmap\(file\)/);
  assert.match(page, /width < 600 \|\| height < 338/);
  assert.match(page, /width > 8000 \|\| height > 8000 \|\| width \* height > 40_000_000/);
  assert.match(page, /URL\.createObjectURL\(file\)/);
  assert.match(page, /URL\.revokeObjectURL\(selectedCreativePreviewUrl\)/);
  assert.match(page, /Podgląd kadrowania 16:9/);
  assert.match(page, /onClick=\{\(\) => void uploadCreative\(selectedCreative\)\}/);
  assert.match(page, /Pozostawiono dotychczasową grafikę/);
  assert.match(page, /\|\| selectedCreative !== null/);
  assert.doesNotMatch(page, /async function selectCreative\(file: File \| null\) \{[\s\S]{0,180}setImagePath\(null\)/);
  assert.doesNotMatch(page, /onChange=\{\(event\) => void uploadCreative\(event\.target\.files/);
});
