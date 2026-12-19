import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

test('creative DELETE verifies the object is absent after Storage removal', async () => {
  const route = await readFile(
    new URL('../app/api/advertising/creative/route.ts', import.meta.url),
    'utf8',
  );

  assert.match(route, /\.remove\(\[imagePath\]\)/);
  assert.match(route, /\.list\(folder, \{ search: fileName, limit: 10 \}\)/);
  assert.match(route, /if \(remainingFiles\?\.some\(\(file\) => file\.name === fileName\)\)/);
  assert.match(route, /Storage potwierdził żądanie, ale plik nadal istnieje\./);
});

test('creative management UI reports referenced and unconfirmed cleanup outcomes', async () => {
  const page = await readFile(
    new URL('../app/admin/reklamy/page.tsx', import.meta.url),
    'utf8',
  );

  assert.match(page, /cleanupResponse\.status === 409/);
  assert.match(page, /Poprzednia grafika nadal jest przypisana do kampanii/);
  assert.match(page, /cleanupResult\.removed !== true/);
  assert.match(page, /Nie udało się potwierdzić usunięcia poprzedniej grafiki/);
});
