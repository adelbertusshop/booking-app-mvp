/**
 * Read a request body without buffering more than the caller's byte limit.
 *
 * The limit is enforced against bytes delivered by the stream, not the
 * untrusted Content-Length header. The returned string is decoded strictly
 * as UTF-8 so signed webhook payloads are never silently rewritten.
 *
 * @param {Request} request
 * @param {number} maxBytes
 * @returns {Promise<
 *   | { ok: true, body: string }
 *   | { ok: false, reason: 'too_large' | 'read_error' | 'invalid_utf8' }
 * >}
 */
export async function readLimitedRequestBody(request, maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError('maxBytes must be a non-negative safe integer');
  }

  if (!request.body) return { ok: true, body: '' };

  const reader = request.body.getReader();
  /** @type {Uint8Array[]} */
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try {
          void reader.cancel().catch(() => undefined);
        } catch {
          // The size limit has already been enforced; cancellation is best effort.
        }
        return { ok: false, reason: 'too_large' };
      }

      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: 'read_error' };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // A stream implementation may already have released or invalidated the lock.
    }
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return {
      ok: true,
      body: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
    };
  } catch {
    return { ok: false, reason: 'invalid_utf8' };
  }
}
