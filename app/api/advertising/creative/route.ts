import { NextResponse } from 'next/server';
import { readLimitedRequestBody } from '@/lib/advertising/read-limited-request-body.mjs';
import {
  authenticateAdvertisingRequest,
  requireAdvertisingPlatformAdmin,
} from '@/lib/advertising/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_PATH_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:png|jpg|webp)$/i;

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function PATCH(request: Request) {
  const auth = await authenticateAdvertisingRequest(request);
  if (!auth.ok) return auth.response;
  const adminError = requireAdvertisingPlatformAdmin(auth.context.user);
  if (adminError) return adminError;

  const bodyResult = await readLimitedRequestBody(request, 4 * 1024);
  if (!bodyResult.ok) {
    return fail(bodyResult.reason === 'too_large' ? 'Żądanie jest zbyt duże.' : 'Nieprawidłowe dane grafiki.', bodyResult.reason === 'too_large' ? 413 : 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyResult.body);
  } catch {
    return fail('Nieprawidłowe dane grafiki.', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail('Nieprawidłowe dane grafiki.', 400);
  }

  const input = body as Record<string, unknown>;
  const campaignId = input.campaignId;
  const imagePath = input.imagePath;
  if (typeof campaignId !== 'string' || !UUID_RE.test(campaignId)) {
    return fail('Nieprawidłowy identyfikator kampanii.', 400);
  }
  if (typeof imagePath !== 'string' || imagePath.length > 128 ||
      !IMAGE_PATH_RE.test(imagePath) || !imagePath.startsWith(auth.context.user.id + '/')) {
    return fail('Nieprawidłowa ścieżka grafiki.', 400);
  }

  const [folder, fileName] = imagePath.split('/');
  const { data: storedFiles, error: storageError } = await auth.context.supabase.storage
    .from('lumar-advertising')
    .list(folder, { search: fileName, limit: 10 });
  if (storageError) return fail('Nie udało się zweryfikować przesłanej grafiki.', 503);
  if (!storedFiles?.some((file) => file.name === fileName)) {
    return fail('Przesłana grafika nie istnieje.', 400);
  }

  const { data: campaign, error: lookupError } = await auth.context.supabase
    .from('ad_campaigns')
    .select('id, status, image_path')
    .eq('id', campaignId)
    .in('status', ['pending_review', 'active'])
    .maybeSingle();
  if (lookupError) return fail('Nie udało się odczytać kampanii.', 503);
  if (!campaign) return fail('Nie znaleziono aktywnej lub oczekującej kampanii.', 404);

  const { data: updated, error: updateError } = await auth.context.supabase
    .from('ad_campaigns')
    .update({ image_path: imagePath, updated_at: new Date().toISOString() })
    .eq('id', campaignId)
    .in('status', ['pending_review', 'active'])
    .select('id, image_path, status')
    .maybeSingle();
  if (updateError) return fail('Nie udało się przypisać grafiki do kampanii.', 503);
  if (!updated) return fail('Kampania zmieniła status. Odśwież panel i spróbuj ponownie.', 409);

  return NextResponse.json({ campaign: updated, previousImagePath: campaign.image_path }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}


export async function DELETE(request: Request) {
  const auth = await authenticateAdvertisingRequest(request);
  if (!auth.ok) return auth.response;
  const adminError = requireAdvertisingPlatformAdmin(auth.context.user);
  if (adminError) return adminError;

  const bodyResult = await readLimitedRequestBody(request, 4 * 1024);
  if (!bodyResult.ok) {
    return fail(bodyResult.reason === 'too_large' ? 'Żądanie jest zbyt duże.' : 'Nieprawidłowe dane grafiki.', bodyResult.reason === 'too_large' ? 413 : 400);
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyResult.body);
  } catch {
    return fail('Nieprawidłowe dane grafiki.', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail('Nieprawidłowe dane grafiki.', 400);
  }

  const imagePath = (body as Record<string, unknown>).imagePath;
  if (typeof imagePath !== 'string' || imagePath.length > 128 ||
      !IMAGE_PATH_RE.test(imagePath) || !imagePath.startsWith(auth.context.user.id + '/')) {
    return fail('Nieprawidłowa ścieżka grafiki.', 400);
  }

  const { data: references, error: referenceError } = await auth.context.supabase
    .from('ad_campaigns')
    .select('id')
    .eq('image_path', imagePath)
    .limit(1);
  if (referenceError) return fail('Nie udało się sprawdzić użycia grafiki.', 503);
  if (references && references.length > 0) {
    return fail('Grafika jest nadal przypisana do kampanii i nie może zostać usunięta.', 409);
  }

  const { error: removeError } = await auth.context.supabase.storage
    .from('lumar-advertising')
    .remove([imagePath]);
  if (removeError) return fail('Nie udało się usunąć nieużywanej grafiki.', 503);

  // Confirm the object is actually gone; Storage remove responses alone are not
  // treated as proof that the object disappeared.
  const [folder, fileName] = imagePath.split('/');
  const { data: remainingFiles, error: verifyError } = await auth.context.supabase.storage
    .from('lumar-advertising')
    .list(folder, { search: fileName, limit: 10 });
  if (verifyError) return fail('Nie udało się potwierdzić usunięcia grafiki.', 503);
  if (remainingFiles?.some((file) => file.name === fileName)) {
    return fail('Storage potwierdził żądanie, ale plik nadal istnieje.', 503);
  }

  return NextResponse.json({ removed: true }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
