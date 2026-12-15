import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readLimitedRequestBody } from '@/lib/advertising/read-limited-request-body.mjs';
import { createAdvertisingEventDeduplication } from '@/lib/advertising/event-dedupe.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLACEMENTS = new Set(['salon_catalog', 'lumar_pages']);
const MAX_EVENT_BYTES = 4 * 1024;

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  const declaredLength = Number(request.headers.get('content-length') ?? 0);
  if (declaredLength > MAX_EVENT_BYTES) return fail('Żądanie jest zbyt duże.', 413);

  const bodyResult = await readLimitedRequestBody(request, MAX_EVENT_BYTES);
  if (!bodyResult.ok) {
    if (bodyResult.reason === 'too_large') return fail('Żądanie jest zbyt duże.', 413);
    if (bodyResult.reason === 'invalid_utf8') return fail('Nieprawidłowe dane zdarzenia.', 400);
    return fail('Nie udało się odczytać żądania.', 503);
  }

  let body: unknown;
  try {
    body = JSON.parse(bodyResult.body);
  } catch {
    return fail('Nieprawidłowe dane zdarzenia.', 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return fail('Nieprawidłowe dane zdarzenia.', 400);
  }

  const input = body as Record<string, unknown>;
  const campaignId = input.campaignId;
  const eventType = input.eventType;
  const placement = input.placement;
  if (typeof campaignId !== 'string' || !UUID_RE.test(campaignId) ||
      (eventType !== 'impression' && eventType !== 'click') ||
      typeof placement !== 'string' || !PLACEMENTS.has(placement)) {
    return fail('Nieprawidłowe dane zdarzenia.', 400);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!supabaseUrl || !serviceRoleKey) return fail('Pomiar reklam jest chwilowo niedostępny.', 503);

  const now = new Date().toISOString();
  const deduplication = createAdvertisingEventDeduplication(request, {
    campaignId,
    eventType,
    secret: serviceRoleKey,
    now: new Date(now),
  });
  if (!deduplication) {
    return fail('Nie można bezpiecznie zweryfikować źródła zdarzenia.', 503);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data: campaign, error: lookupError } = await supabase
    .from('ad_campaigns')
    .select('id, placement, status, starts_at, ends_at')
    .eq('id', campaignId)
    .eq('placement', placement)
    .eq('status', 'active')
    .lte('starts_at', now)
    .gt('ends_at', now)
    .maybeSingle();

  if (lookupError) return fail('Nie udało się zweryfikować kampanii.', 503);
  if (!campaign) return fail('Kampania nie jest aktywna.', 404);

  const { error } = await supabase.from('ad_events').insert({
    campaign_id: campaignId,
    event_type: eventType,
    placement,
    occurred_at: now,
    visitor_hash: deduplication.visitorHash,
    dedupe_bucket: deduplication.dedupeBucket,
  });

  // The unique index is the concurrency-safe deduplication boundary.
  if (error?.code === '23505') {
    return NextResponse.json({ recorded: false, duplicate: true }, {
      status: 202,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  if (error) return fail('Nie udało się zapisać zdarzenia reklamy.', 503);

  return NextResponse.json({ recorded: true }, {
    status: 201,
    headers: { 'Cache-Control': 'no-store' },
  });
}
