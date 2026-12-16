-- Archive advertising event counts after 90 days and retain daily aggregates
-- for at most 12 months after the campaign end date.
-- This migration is additive. It does not execute until explicitly applied.

begin;

create table public.ad_event_daily_stats (
  campaign_id uuid not null references public.ad_campaigns(id) on delete cascade,
  event_date date not null,
  impressions bigint not null default 0 check (impressions >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, event_date)
);

create index ad_event_daily_stats_event_date_idx
  on public.ad_event_daily_stats (event_date);

alter table public.ad_event_daily_stats enable row level security;
revoke all on table public.ad_event_daily_stats from public, anon, authenticated;
grant all on table public.ad_event_daily_stats to service_role;

comment on table public.ad_event_daily_stats is
  'Daily campaign-level advertising totals retained after detailed event rows are removed.';

create or replace function public.lumar_advertising_event_stats(p_campaign_ids uuid[])
returns table (
  campaign_id uuid,
  impressions bigint,
  clicks bigint
)
language sql
stable
security definer
set search_path = pg_catalog
as $$
  with totals as (
    select
      e.campaign_id,
      count(*) filter (where e.event_type = 'impression')::bigint as impressions,
      count(*) filter (where e.event_type = 'click')::bigint as clicks
    from public.ad_events e
    where e.campaign_id = any(p_campaign_ids)
    group by e.campaign_id

    union all

    select
      s.campaign_id,
      sum(s.impressions)::bigint as impressions,
      sum(s.clicks)::bigint as clicks
    from public.ad_event_daily_stats s
    where s.campaign_id = any(p_campaign_ids)
    group by s.campaign_id
  )
  select
    t.campaign_id,
    sum(t.impressions)::bigint as impressions,
    sum(t.clicks)::bigint as clicks
  from totals t
  group by t.campaign_id;
$$;

revoke all on function public.lumar_advertising_event_stats(uuid[]) from public, anon, authenticated;
grant execute on function public.lumar_advertising_event_stats(uuid[]) to service_role;

create or replace function public.lumar_archive_advertising_events()
returns table (
  archived_events bigint,
  deleted_daily_aggregates bigint
)
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_now timestamptz;
  v_cutoff timestamptz;
  v_archived_events bigint := 0;
  v_deleted_daily_aggregates bigint := 0;
begin
  -- Serialize runs so overlapping cron invocations cannot double-count rows.
  perform pg_catalog.pg_advisory_xact_lock(20261216, 1);
  v_now := pg_catalog.clock_timestamp();
  v_cutoff := v_now - interval '90 days';

  insert into public.ad_event_daily_stats as current_totals (
    campaign_id,
    event_date,
    impressions,
    clicks,
    updated_at
  )
  select
    e.campaign_id,
    (e.occurred_at at time zone 'UTC')::date,
    count(*) filter (where e.event_type = 'impression')::bigint,
    count(*) filter (where e.event_type = 'click')::bigint,
    v_now
  from public.ad_events e
  where e.occurred_at < v_cutoff
  group by e.campaign_id, (e.occurred_at at time zone 'UTC')::date
  on conflict (campaign_id, event_date) do update
    set impressions = current_totals.impressions + excluded.impressions,
        clicks = current_totals.clicks + excluded.clicks,
        updated_at = excluded.updated_at;

  delete from public.ad_events
  where occurred_at < v_cutoff;
  get diagnostics v_archived_events = row_count;

  delete from public.ad_event_daily_stats s
  using public.ad_campaigns c
  where c.id = s.campaign_id
    and c.ends_at is not null
    and c.ends_at < v_now - interval '12 months';
  get diagnostics v_deleted_daily_aggregates = row_count;

  return query
    select v_archived_events, v_deleted_daily_aggregates;
end;
$$;

revoke all on function public.lumar_archive_advertising_events() from public, anon, authenticated;
grant execute on function public.lumar_archive_advertising_events() to service_role;

commit;
