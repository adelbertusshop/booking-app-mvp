-- Reduce duplicate public advertising events without storing raw IP addresses.
-- The server stores only a short-lived, campaign-scoped HMAC fingerprint and time bucket.
-- Existing events remain valid and are not rewritten.
begin;

alter table public.ad_events
  add column visitor_hash text null
    check (visitor_hash is null or visitor_hash ~ '^[0-9a-f]{64}$'),
  add column dedupe_bucket timestamptz null;

create unique index ad_events_dedupe_unique_idx
  on public.ad_events (campaign_id, event_type, dedupe_bucket, visitor_hash)
  where visitor_hash is not null and dedupe_bucket is not null;

comment on column public.ad_events.visitor_hash is
  'Short-lived campaign/event-scoped HMAC fingerprint; never stores a raw IP address.';
comment on column public.ad_events.dedupe_bucket is
  'Start of the event-type-specific deduplication window.';

commit;
