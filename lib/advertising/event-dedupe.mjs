import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

const WINDOW_MS = {
  impression: 60 * 60 * 1000,
  click: 10 * 60 * 1000,
};

/**
 * Build a short-lived, campaign-scoped visitor fingerprint for event deduplication.
 * Vercel overwrites x-real-ip with the client IP. The raw address is never returned
 * or persisted; the HMAC changes for each time bucket and cannot link activity
 * across campaigns or windows.
 *
 * @param {Request} request
 * @param {{ campaignId: string, eventType: 'impression' | 'click', secret: string, now?: Date }} options
 * @returns {{ visitorHash: string, dedupeBucket: string } | null}
 */
export function createAdvertisingEventDeduplication(request, options) {
  const { campaignId, eventType, secret, now = new Date() } = options ?? {};
  if (!campaignId || !secret || !Object.hasOwn(WINDOW_MS, eventType)) return null;

  const ip = request.headers.get('x-real-ip')?.trim();
  if (!ip || isIP(ip) === 0) return null;

  const windowMs = WINDOW_MS[eventType];
  const bucketStart = Math.floor(now.getTime() / windowMs) * windowMs;
  const dedupeBucket = new Date(bucketStart).toISOString();
  const visitorHash = createHmac('sha256', secret)
    .update([dedupeBucket, campaignId, eventType, ip].join('\n'))
    .digest('hex');

  return { visitorHash, dedupeBucket };
}
