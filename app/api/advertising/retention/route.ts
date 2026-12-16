import { timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET ?? '';
  const authorization = request.headers.get('authorization') ?? '';
  const expected = `Bearer ${secret}`;
  if (!secret || authorization.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(authorization), Buffer.from(expected));
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, {
      status: 401,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // Retention remains opt-in until the matching database migration is applied
  // and the operator explicitly enables it in this Vercel environment.
  if (process.env.LUMAR_ADVERTISING_RETENTION_ENABLED !== 'true') {
    return NextResponse.json({ skipped: true, reason: 'retention_disabled' }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json({ error: 'Advertising database is not configured.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { data, error } = await supabase.rpc('lumar_archive_advertising_events');

  if (error) {
    return NextResponse.json({ error: 'Nie udało się wykonać retencji zdarzeń reklamowych.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const result = Array.isArray(data) ? data[0] : data;
  return NextResponse.json({
    archivedEvents: Number(result?.archived_events ?? 0),
    deletedDailyAggregates: Number(result?.deleted_daily_aggregates ?? 0),
  }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
