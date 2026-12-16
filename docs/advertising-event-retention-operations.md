# LUMAR advertising event retention

## Policy

- Detailed event rows in `public.ad_events` are archived and deleted by the daily job after 90 days (up to 24 hours of scheduling delay).
- The retention job groups older rows by campaign and UTC calendar day.
- Daily totals are stored in `public.ad_event_daily_stats`.
- Daily aggregates are deleted by the daily job after the related campaign has ended for 12 months (up to 24 hours of scheduling delay).
- The advertiser metrics RPC reads both live event rows and archived daily aggregates.
- The archive and delete operations run in one database transaction and are serialized with a transaction-scoped advisory lock.

## Deployment gates

1. Review the migration and privacy wording.
2. Reconcile Preview migration history and confirm the base `ad_events` schema.
3. Apply `20261215122500_lumar_advertising_event_deduplication` first, then `20261216120000_lumar_advertising_event_retention`, to the isolated Preview database only after explicit operator approval. Do not use an indiscriminate `supabase db push`.
4. Verify RLS, grants, RPC permissions and the new table/function definitions.
5. Test aggregation, repeat invocation, concurrent invocation, metric continuity and expiry against Preview data.
6. Keep `LUMAR_ADVERTISING_RETENTION_ENABLED` unset or set to `false` until those checks pass.
7. Only then enable the flag in Preview and invoke the authenticated retention endpoint manually once.
8. Production requires a separate approval, migration reconciliation, deployment plan and legal review.

The Vercel cron is configured for 03:17 UTC daily and is registered with a production deployment; Preview deployments do not execute the scheduled job. The endpoint is a no-op unless the environment flag is exactly `true` and `CRON_SECRET` is configured.

## Important limitations

- The migration is additive and is not applied by this code change.
- Existing event rows are not changed until the database function is explicitly called.
- The privacy notice is a proposed product notice, not a legal opinion. Confirm controller roles, lawful basis, balancing test, processor arrangements and any additional disclosure duties before production.
