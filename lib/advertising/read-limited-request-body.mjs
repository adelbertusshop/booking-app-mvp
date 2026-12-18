/**
 * Read a request body without buffering more than the caller's byte limit.
 * The limit is enforced against streamed bytes, never the untrusted Content-Length.
 * @param {Request} request
 * @param {number} maxBytes
 * @returns {Promise<{ok:true,bytes:Uint8Array}|{ok:false,reason:'too_large'|'read_error'}>}
 */
export async function readLimitedRequestBytes(request, maxBytes) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError('maxBytes must be a non-negative safe integer');
  }
  if (!request.body) return { ok: true, bytes: new Uint8Array() };

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        try { void reader.cancel().catch(() => undefined); } catch {}
        return { ok: false, reason: 'too_large' };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, reason: 'read_error' };
  } finally {
    try { reader.releaseLock(); } catch {}
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

/**
 * Text wrapper used by JSON and signed webhook endpoints.
 * @param {Request} request
 * @param {number} maxBytes
 * @returns {Promise<{ok:true,body:string}|{ok:false,reason:'too_large'|'read_error'|'invalid_utf8'}>}
 */
export async function readLimitedRequestBody(request, maxBytes) {
  const result = await readLimitedRequestBytes(request, maxBytes);
  if (!result.ok) return result;
  try {
    return { ok: true, body: new TextDecoder('utf-8', { fatal: true }).decode(result.bytes) };
  } catch {
    return { ok: false, reason: 'invalid_utf8' };
  }
}
