import { NextResponse } from 'next/server';
import {
  authenticateAdvertisingRequest,
} from '@/lib/advertising/auth';

export const dynamic = 'force-dynamic';
// Next.js 14.2 route handlers that export only GET do not get `revalidate = 0` from
// `force-dynamic`, so Supabase GET requests (PostgREST and getUser) would be served
// from the Data Cache. Opt out explicitly so every request reads fresh data.
export const fetchCache = 'force-no-store';

export async function GET(request: Request) {
  const auth = await authenticateAdvertisingRequest(request);
  if (!auth.ok) return auth.response;

  const supabase = auth.context.supabase;
  const userId = auth.context.user.id;

  const { data, error } = await supabase
    .from('ad_orders')
    .select(`
      id,
      campaign_id,
      package_id,
      client_type,
      duration_days,
      amount_net_minor,
      amount_total_minor,
      currency,
      status,
      stripe_checkout_session_id,
      paid_at,
      created_at
    `)
    .eq('advertiser_user_id', userId)
    .order('created_at', { ascending: false })
    .range(0, 49);

  if (error) {
    return NextResponse.json({ error: 'Nie udało się pobrać zamówień reklamowych.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  const campaignIds = (data ?? [])
    .map((order) => order.campaign_id)
    .filter((id): id is string => Boolean(id));

  let campaigns: Array<{
    id: string;
    title: string | null;
    placement: string | null;
    placement_slot: string | null;
    status: string | null;
    starts_at: string | null;
    ends_at: string | null;
    created_at: string | null;
  }> = [];

  if (campaignIds.length > 0) {
    const { data: campaignData, error: campaignError } = await supabase
      .from('ad_campaigns')
      .select('id, title, placement, placement_slot, status, starts_at, ends_at, created_at')
      .in('id', campaignIds);

    if (campaignError) {
      return NextResponse.json({ error: 'Nie udało się pobrać kampanii reklamowych.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    campaigns = campaignData ?? [];
  }

  const campaignsById = new Map(campaigns.map((campaign) => [campaign.id, campaign]));

  const orders = (data ?? []).map((order) => ({
    id: order.id,
    campaignId: order.campaign_id,
    packageId: order.package_id,
    clientType: order.client_type,
    durationDays: order.duration_days,
    amountMinor: order.amount_total_minor ?? order.amount_net_minor,
    currency: order.currency,
    paymentStatus: order.status,
    paidAt: order.paid_at,
    createdAt: order.created_at,
    campaign: order.campaign_id ? campaignsById.get(order.campaign_id) ?? null : null,
  }));

  return NextResponse.json({ orders }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
