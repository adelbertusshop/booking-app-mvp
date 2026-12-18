import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { readLimitedRequestBody, readLimitedRequestBytes } from '../lib/advertising/read-limited-request-body.mjs';

function streamingRequest(chunks, { headers = {}, onCancel } = {}) {
  let index = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (index >= chunks.length) {
        controller.close();
        return;
      }
      controller.enqueue(chunks[index]);
      index += 1;
    },
    cancel(reason) {
      onCancel?.(reason);
    },
  });

  return new Request('https://example.test/webhook', {
    method: 'POST',
    headers,
    body,
    duplex: 'half',
  });
}

test('bounded reader accepts a body exactly at the byte limit', async () => {
  const request = streamingRequest([
    new TextEncoder().encode('{"event":'),
    new TextEncoder().encode('"ok"}'),
  ]);

  const result = await readLimitedRequestBody(request, 14);
  assert.deepEqual(result, { ok: true, body: '{"event":"ok"}' });
});

test('bounded reader rejects an oversized streamed body without Content-Length', async () => {
  let cancelled = false;
  const request = streamingRequest([
    new Uint8Array(3),
    new Uint8Array(4),
  ], {
    onCancel() {
      cancelled = true;
    },
  });

  assert.equal(request.headers.has('content-length'), false);
  const result = await readLimitedRequestBody(request, 6);
  assert.deepEqual(result, { ok: false, reason: 'too_large' });
  assert.equal(cancelled, true, 'the oversized stream should be cancelled');
});

test('bounded reader rejects invalid UTF-8 rather than rewriting signed bytes', async () => {
  const request = streamingRequest([new Uint8Array([0xff, 0xfe])]);
  const result = await readLimitedRequestBody(request, 8);
  assert.deepEqual(result, { ok: false, reason: 'invalid_utf8' });
});

test('bounded reader reports stream read failures', async () => {
  const body = new ReadableStream({
    pull(controller) {
      controller.error(new Error('simulated stream failure'));
    },
  });
  const request = new Request('https://example.test/webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    duplex: 'half',
  });

  const result = await readLimitedRequestBody(request, 128);
  assert.deepEqual(result, { ok: false, reason: 'read_error' });
});

test('bounded reader handles an absent request body', async () => {
  const request = new Request('https://example.test/webhook');
  const result = await readLimitedRequestBody(request, 1);
  assert.deepEqual(result, { ok: true, body: '' });
});

test('Stripe webhook enforces the stream limit before signature verification', async () => {
  const route = await readFile(
    new URL('../app/api/advertising/webhook/route.ts', import.meta.url),
    'utf8',
  );

  assert.match(route, /readLimitedRequestBody\(request, MAX_WEBHOOK_BYTES\)/);
  assert.match(route, /bodyResult\.reason === 'too_large'/);
  assert.match(route, /Could not read request body\.', 503/);
  assert.match(route, /verifyStripeWebhookSignature\(rawBody, signature, webhookSecret\)/);
  assert.doesNotMatch(route, /request\.text\(\)/);
});

test('public event endpoint enforces its 4 KiB stream limit before JSON parsing', async () => {
  const route = await readFile(
    new URL('../app/api/advertising/events/route.ts', import.meta.url),
    'utf8',
  );

  assert.match(route, /const MAX_EVENT_BYTES = 4 \* 1024/);
  assert.match(route, /readLimitedRequestBody\(request, MAX_EVENT_BYTES\)/);
  assert.match(route, /body = JSON\.parse\(bodyResult\.body\)/);
  assert.match(route, /Nie udało się odczytać żądania\.', 503/);
  assert.doesNotMatch(route, /request\.json\(\)/);
});


test('bounded byte reader preserves binary multipart bytes exactly', async () => {
  const binary = new Uint8Array([0x00, 0xff, 0x89, 0x50, 0x4e, 0x47]);
  const request = streamingRequest([binary.slice(0, 2), binary.slice(2)]);
  const result = await readLimitedRequestBytes(request, binary.length);
  assert.equal(result.ok, true);
  assert.deepEqual([...result.bytes], [...binary]);
});

test('upload endpoint enforces streamed multipart limit before FormData parsing', async () => {
  const route = await readFile(
    new URL('../app/api/advertising/upload/route.ts', import.meta.url),
    'utf8',
  );
  assert.match(route, /MAX_REQUEST_BYTES = MAX_BYTES \+ MAX_MULTIPART_OVERHEAD/);
  assert.match(route, /readLimitedRequestBytes\(request, MAX_REQUEST_BYTES\)/);
  assert.match(route, /new Response\(bodyResult\.bytes[\s\S]*?\.formData\(\)/);
  assert.doesNotMatch(route, /request\.formData\(\)/);
});

test('moderation PATCH enforces the 4 KiB stream limit before JSON parsing', async () => {
  const route = await readFile(
    new URL('../app/api/advertising/moderation/route.ts', import.meta.url),
    'utf8',
  );
  assert.match(route, /readLimitedRequestBody\(request, 4 \* 1024\)/);
  assert.match(route, /JSON\.parse\(bodyResult\.body\)/);
  assert.doesNotMatch(route, /request\.json\(\)/);
});

test('public advertising GET never mutates campaign rows', async () => {
  const route = await readFile(
    new URL('../app/api/advertising/public/route.ts', import.meta.url),
    'utf8',
  );
  assert.match(route, /\.eq\('status', 'active'\)/);
  assert.match(route, /\.gt\('ends_at', now\)/);
  assert.doesNotMatch(route, /\.update\(/);
  assert.doesNotMatch(route, /\.insert\(/);
  assert.doesNotMatch(route, /\.delete\(/);
});


test('binary byte reader rejects oversized multipart stream without Content-Length', async () => {
  let cancelled = false;
  const request = streamingRequest([new Uint8Array(4), new Uint8Array(5)], {
    onCancel() { cancelled = true; },
  });
  assert.equal(request.headers.has('content-length'), false);
  const result = await readLimitedRequestBytes(request, 8);
  assert.deepEqual(result, { ok: false, reason: 'too_large' });
  assert.equal(cancelled, true);
});

test('bounded multipart parsing preserves the uploaded binary file', async () => {
  const form = new FormData();
  const original = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0x10]);
  form.append('file', new Blob([original], { type: 'image/png' }), 'pixel.png');
  const request = new Request('https://example.test/upload', {
    method: 'POST',
    body: form,
  });
  const contentType = request.headers.get('content-type');
  assert.ok(contentType?.startsWith('multipart/form-data; boundary='));
  const limited = await readLimitedRequestBytes(request, 1024);
  assert.equal(limited.ok, true);
  if (!limited.ok) return;
  const parsed = await new Response(limited.bytes, {
    headers: { 'Content-Type': contentType },
  }).formData();
  const file = parsed.get('file');
  assert.ok(file instanceof File);
  assert.deepEqual([...new Uint8Array(await file.arrayBuffer())], [...original]);
});
