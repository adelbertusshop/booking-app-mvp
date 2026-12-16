# LUMAR advertising event retention

## Policy

- Detailed event rows in `public.ad_events` are retained for 90 days.
- The retention job groups older rows by campaign and UTC calendar day.
- Daily totals are stored in `public.ad_event_daily_stats`.
- Daily aggregates are deleted when the related campaign ended more than 12 months ago.
- The advertiser metrics RPC reads both live event rows and archived daily aggregates.
- The archive and delete operations run in one database transaction and are serialized with a transaction-scoped advisory lock.

## Deployment gates

1. Review the migration and privacy wording.
2. Apply the migration to the isolated Preview database only after explicit operator approval.
3. Verify RLS, grants, RPC permissions and the new table/function definitions.
4. Test aggregation, repeat invocation, concurrent invocation, metric continuity and expiry against Preview data.
5. Keep `LUMAR_ADVERTISING_RETENTION_ENABLED` unset or set to `false` until those checks pass.
6. Only then enable the flag in Preview and run the authenticated retention endpoint once.
7. Production requires a separate approval, migration plan and legal review.

The Vercel cron is scheduled daily at 03:17 UTC. It calls the endpoint, but the endpoint is a no-op unless the environment flag is exactly `true` and `CRON_SECRET` is configured.

## Important limitations

- The migration is additive and is not applied by this code change.
- Existing event rows are not changed until the database function is explicitly called.
- The privacy notice is a proposed product notice, not a legal opinion. Confirm controller roles, lawful basis, balancing test, processor arrangements and any additional disclosure duties before production.
