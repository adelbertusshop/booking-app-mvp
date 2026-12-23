import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  ADVERTISING_IMAGE_PATH_MAX_LENGTH,
  isAdvertisingImagePathForUser,
} from '../lib/advertising/image-path.mjs';

const USER_ID = '0ef4a235-d283-4602-89c5-1ed7144078b7';
const OTHER_USER_ID = '7b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';
const FILE_ID = 'ce86c5e0-8434-408d-acff-fd661ef224cb';
const valid = (extension = 'jpg') => `${USER_ID}/${FILE_ID}.${extension}`;

test('accepts the exact path returned by the upload endpoint in the reported incident', () => {
  assert.equal(
    isAdvertisingImagePathForUser(`${USER_ID}/${FILE_ID}.jpg`, USER_ID),
    true,
  );
});

test('accepts every extension that the upload endpoint can produce', () => {
  for (const extension of ['jpg', 'png', 'webp']) {
    assert.equal(isAdvertisingImagePathForUser(valid(extension), USER_ID), true, extension);
  }
});

test('accepts paths generated exactly like the upload endpoint does (contract test)', () => {
  for (const extension of ['jpg', 'png', 'webp']) {
    for (let i = 0; i < 25; i += 1) {
      const generated = `${USER_ID}/${randomUUID()}.${extension}`;
      assert.equal(isAdvertisingImagePathForUser(generated, USER_ID), true, generated);
    }
  }
});

test('rejects a path that belongs to a different user', () => {
  assert.equal(isAdvertisingImagePathForUser(valid(), OTHER_USER_ID), false);
  assert.equal(isAdvertisingImagePathForUser(`${OTHER_USER_ID}/${FILE_ID}.jpg`, USER_ID), false);
});

test('rejects missing, empty or non-string user ids', () => {
  for (const userId of [undefined, null, '', 0, {}]) {
    assert.equal(isAdvertisingImagePathForUser(valid(), userId), false);
  }
});

test('rejects disallowed or malformed extensions', () => {
  for (const suffix of ['', '.gif', '.svg', '.jpeg', '.bmp', '.jpg.png', '.png.exe', '.', '.jpg ', '.jpg/']) {
    assert.equal(isAdvertisingImagePathForUser(`${USER_ID}/${FILE_ID}${suffix}`, USER_ID), false, suffix);
  }
});

test('rejects path traversal, extra segments and slashes', () => {
  const rejected = [
    `${USER_ID}/../${OTHER_USER_ID}/${FILE_ID}.jpg`,
    `${USER_ID}/..${FILE_ID}.jpg`,
    `${USER_ID}//${FILE_ID}.jpg`,
    `/${USER_ID}/${FILE_ID}.jpg`,
    `${USER_ID}/${FILE_ID}.jpg/`,
    `${USER_ID}/sub/${FILE_ID}.jpg`,
    `${USER_ID}\\${FILE_ID}.jpg`,
    `${USER_ID}/%2e%2e/${FILE_ID}.jpg`,
  ];
  for (const path of rejected) assert.equal(isAdvertisingImagePathForUser(path, USER_ID), false, path);
});

test('rejects full URLs instead of Storage paths', () => {
  const urls = [
    `https://example.supabase.co/storage/v1/object/public/lumar-advertising/${valid()}`,
    `http://example.com/${valid()}`,
    `data:image/png;base64,AAAA`,
    `//evil.example/${valid()}`,
  ];
  for (const url of urls) assert.equal(isAdvertisingImagePathForUser(url, USER_ID), false, url);
});

test('rejects control characters, whitespace and trailing newlines', () => {
  for (const path of [`${valid()}\n`, ` ${valid()}`, `${valid()} `, `${valid()}\u0000`, `${USER_ID}/${FILE_ID}\t.jpg`]) {
    assert.equal(isAdvertisingImagePathForUser(path, USER_ID), false, JSON.stringify(path));
  }
});

test('rejects non-string values and over-long paths', () => {
  for (const value of [undefined, null, 0, 12, {}, [], [valid()], true]) {
    assert.equal(isAdvertisingImagePathForUser(value, USER_ID), false);
  }
  assert.equal(ADVERTISING_IMAGE_PATH_MAX_LENGTH, 128);
  assert.equal(isAdvertisingImagePathForUser(`${USER_ID}/${'a'.repeat(ADVERTISING_IMAGE_PATH_MAX_LENGTH)}.jpg`, USER_ID), false);
});

test('rejects identifiers that are not UUIDs', () => {
  assert.equal(isAdvertisingImagePathForUser(`${USER_ID}/not-a-uuid.jpg`, USER_ID), false);
  assert.equal(isAdvertisingImagePathForUser('abc/def.jpg', 'abc'), false);
});

test('checkout and creative endpoints share the same validator (they must not drift apart again)', async () => {
  const checkout = await readFile(new URL('../app/api/advertising/checkout/route.ts', import.meta.url), 'utf8');
  const creative = await readFile(new URL('../app/api/advertising/creative/route.ts', import.meta.url), 'utf8');
  for (const [name, source] of [['checkout', checkout], ['creative', creative]]) {
    assert.match(source, /import \{ isAdvertisingImagePathForUser \} from '@\/lib\/advertising\/image-path\.mjs';/, `${name} imports the shared validator`);
    assert.match(source, /isAdvertisingImagePathForUser\(imagePath, auth\.context\.user\.id\)/, `${name} calls it with the signed-in user id`);
    assert.doesNotMatch(source, /IMAGE_PATH_RE\s*=/, `${name} must not define its own image path regex`);
    assert.doesNotMatch(source, /\.test\(imagePath\)/, `${name} must not test imagePath inline`);
  }
  assert.doesNotMatch(checkout, /A-Za-z0-9\]\[A-Za-z0-9\/_-\]/, 'the old checkout whitelist (no dot) is gone');
  assert.match(checkout, /Nieprawidłowa ścieżka grafiki reklamowej\./);
  assert.match(creative, /Nieprawidłowa ścieżka grafiki\./);
});
