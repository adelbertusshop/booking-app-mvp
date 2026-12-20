import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { authenticateAdvertisingRequest } from '@/lib/advertising/auth';
import { readLimitedRequestBytes } from '@/lib/advertising/read-limited-request-body.mjs';
import { readImageDimensions, validateImageDimensions } from '@/lib/advertising/image-dimensions.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BUCKET = 'lumar-advertising';
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_OVERHEAD = 64 * 1024;
const MAX_REQUEST_BYTES = MAX_BYTES + MAX_MULTIPART_OVERHEAD;

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function detectImage(bytes: Uint8Array): { mime: string; extension: string } | null {
  if (bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
      bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a) {
    return { mime: 'image/png', extension: 'png' };
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', extension: 'jpg' };
  }
  if (bytes.length >= 12 &&
      String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' &&
      String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP') {
    return { mime: 'image/webp', extension: 'webp' };
  }
  return null;
}

export async function POST(request: Request) {
  if (process.env.VERCEL_ENV === 'production') {
    return fail('Przesyłanie reklam jest wyłączone w środowisku produkcyjnym.', 503);
  }

  const contentType = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data\s*;\s*boundary=/i.test(contentType)) {
    return fail('Żądanie musi zawierać formularz multipart z plikiem.', 400);
  }

  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) return fail('Nieprawidłowy rozmiar żądania.', 400);
    if (length > MAX_REQUEST_BYTES) return fail('Grafika może mieć maksymalnie 5 MB.', 413);
  }

  const auth = await authenticateAdvertisingRequest(request);
  if (!auth.ok) return auth.response;

  const bodyResult = await readLimitedRequestBytes(request, MAX_REQUEST_BYTES);
  if (!bodyResult.ok) {
    if (bodyResult.reason === 'too_large') return fail('Grafika może mieć maksymalnie 5 MB.', 413);
    return fail('Nie udało się odczytać przesłanego pliku.', 400);
  }

  let form: FormData;
  try {
    // Use a concrete ArrayBuffer for the Fetch BodyInit type and parse only
    // after the complete multipart stream has passed the hard byte limit.
    const multipartBuffer = new ArrayBuffer(bodyResult.bytes.byteLength);
    new Uint8Array(multipartBuffer).set(bodyResult.bytes);
    form = await new Response(multipartBuffer, {
      headers: { 'Content-Type': contentType },
    }).formData();
  } catch {
    return fail('Nie udało się odczytać przesłanego pliku.', 400);
  }

  const file = form.get('file');
  if (!(file instanceof File)) return fail('Wybierz plik graficzny.', 400);
  if (file.size < 1 || file.size > MAX_BYTES) return fail('Grafika może mieć maksymalnie 5 MB.', 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImage(bytes);
  if (!detected || file.type !== detected.mime) {
    return fail('Dozwolone są prawidłowe pliki JPG, PNG lub WEBP.', 415);
  }

  const dimensions = readImageDimensions(bytes);
  const dimensionCheck = validateImageDimensions(dimensions);
  if (!dimensionCheck.valid) {
    if (dimensionCheck.reason === 'too_small') {
      return fail('Grafika jest za mała. Minimalny rozmiar to 600 × 338 px.', 422);
    }
    if (dimensionCheck.reason === 'too_large') {
      return fail('Grafika ma zbyt duże wymiary. Maksymalnie 8000 × 8000 px i 40 megapikseli.', 422);
    }
    return fail('Nie udało się odczytać wymiarów grafiki. Wybierz prawidłowy plik JPG, PNG lub WEBP.', 415);
  }

  const path = `${auth.context.user.id}/${randomUUID()}.${detected.extension}`;
  const { error } = await auth.context.supabase.storage
    .from(BUCKET)
    .upload(path, bytes, {
      contentType: detected.mime,
      cacheControl: '31536000',
      upsert: false,
    });

  if (error) return fail('Nie udało się zapisać grafiki. Spróbuj ponownie.', 503);

  return NextResponse.json({ imagePath: path }, {
    status: 201,
    headers: { 'Cache-Control': 'no-store' },
  });
}
