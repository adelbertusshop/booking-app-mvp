alter table public.ad_campaigns
  add column if not exists advertiser_name text null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.ad_campaigns'::regclass
      and conname = 'ad_campaigns_advertiser_name_check'
  ) then
    alter table public.ad_campaigns
      add constraint ad_campaigns_advertiser_name_check
      check (advertiser_name is null or char_length(btrim(advertiser_name)) between 2 and 160);
  end if;
end
$$;

comment on column public.ad_campaigns.advertiser_name is
  'Display name supplied by external advertising customers; null for LUMAR salons.';
