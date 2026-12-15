import assert from 'node:assert/strict';
import test from 'node:test';
import { createAdvertisingEventDeduplication } from '../lib/advertising/event-dedupe.mjs';

const campaignId = '8d8a20d0-77b8-4e8a-a9b2-4c8f39b5c6e1';
const secret = 'test-secret-that-is-never-used-in-production';

function request(ip = '203.0.113.10') {
  return new Request('https://example.test/api/advertising/events', {
    method: 'POST',
    headers: { 'x-real-ip': ip },
  });
}

test('same campaign, event, IP and window produce the same fingerprint', () => {
  const now = new Date('2026-12-15T12:05:00.000Z');
  const first = createAdvertisingEventDeduplication(request(), {
    campaignId, eventType: 'impression', secret, now,
  });
  const second = createAdvertisingEventDeduplication(request(), {
    campaignId, eventType: 'impression', secret, now: new Date('2026-12-15T12:45:00.000Z'),
  });

  assert.deepEqual(first, second);
  assert.equal(first.dedupeBucket, '2026-12-15T12:00:00.000Z');
  assert.match(first.visitorHash, /^[0-9a-f]{64}$/);
});

test('impressions and clicks use their respective deduplication windows', () => {
  const now = new Date('2026-12-15T12:05:00.000Z');
  const impression = createAdvertisingEventDeduplication(request(), {
    campaignId, eventType: 'impression', secret, now,
  });
  const click = createAdvertisingEventDeduplication(request(), {
    campaignId, eventType: 'click', secret, now,
  });

  assert.equal(impression.dedupeBucket, '2026-12-15T12:00:00.000Z');
  assert.equal(click.dedupeBucket, '2026-12-15T12:00:00.000Z');
  assert.notEqual(impression.visitorHash, click.visitorHash);
});

test('fingerprints cannot be linked across campaigns or time windows', () => {
  const now = new Date('2026-12-15T12:05:00.000Z');
  const first = createAdvertisingEventDeduplication(request(), {
    campaignId, eventType: 'click', secret, now,
  });
  const otherCampaign = createAdvertisingEventDeduplication(request(), {
    campaignId: '4a75d3e0-859f-4cb6-ac6b-f08aaea7508d', eventType: 'click', secret, now,
  });
  const nextWindow = createAdvertisingEventDeduplication(request(), {
    campaignId, eventType: 'click', secret, now: new Date('2026-12-15T12:11:00.000Z'),
  });

  assert.notEqual(first.visitorHash, otherCampaign.visitorHash);
  assert.notEqual(first.visitorHash, nextWindow.visitorHash);
});

test('missing or invalid client IP is rejected', () => {
  assert.equal(createAdvertisingEventDeduplication(request('not-an-ip'), {
    campaignId, eventType: 'impression', secret,
  }), null);
  assert.equal(createAdvertisingEventDeduplication(new Request('https://example.test'), {
    campaignId, eventType: 'impression', secret,
  }), null);
});

test('raw IP address is not included in the persisted fingerprint result', () => {
  const result = createAdvertisingEventDeduplication(request('203.0.113.10'), {
    campaignId, eventType: 'impression', secret, now: new Date('2026-12-15T12:05:00.000Z'),
  });

  assert.deepEqual(Object.keys(result).sort(), ['dedupeBucket', 'visitorHash']);
  assert.equal(JSON.stringify(result).includes('203.0.113.10'), false);
});
