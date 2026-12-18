# LUMAR advertising event retention

## Policy

- Detailed event rows in `public.ad_events` are archived and deleted by the retention job after 90 days (the daily schedule may add up to 24 hours).
- Older rows are grouped by campaign and UTC calendar day.
- Daily totals are stored in `public.ad_event_daily_stats`.
- Daily aggregates are deleted after the related campaign has ended for 12 months (the daily schedule may add up to 24 hours).
- Advertiser metrics must combine live event rows and archived daily aggregates.
- Archive and deletion run in one database transaction, serialized with a transaction-scoped advisory lock.

## Current Preview state

The following migrations have already been applied to the isolated Supabase Preview project `vicfscuointkoksevocs`:

1. `20261216121240_lumar_advertising_event_deduplication.sql`
2. `20261216121254_lumar_advertising_event_retention.sql`

The corresponding remote migration versions were verified as `20261216121240` and `20261216121254`. The Preview schema was checked for the deduplication columns/index, daily aggregate table, RLS, RPC functions and service-role-only permissions.

The retention function was exercised in a rolled-back transaction using synthetic events older than 90 days. The test confirmed archive counts, daily totals, deletion of detailed rows and idempotent repeat invocation. A concurrent insert test confirmed the unique deduplication index rejects the second identical event. No real event rows were deleted by these tests.

The public events HTTP endpoint was also smoke-tested in Preview:
- malformed JSON: HTTP 400;
- oversized body: HTTP 413;
- inactive/nonexistent campaign: HTTP 404;
- valid synthetic impression: HTTP 201;
- repeated event from the same test client: HTTP 202 duplicate.

The exact synthetic event row was removed after the test and verified absent.

## Deployment gates

1. Do not reapply the two Preview migrations. Their versions are already recorded in the Preview migration history.
2. Before any production migration, independently inspect production migration history and schema. Do not use an indiscriminate `supabase db push`.
3. Review the migration SQL and privacy wording with the responsible legal/privacy reviewer.
4. Keep `LUMAR_ADVERTISING_RETENTION_ENABLED` unset or set to `false` until a separate explicit approval.
5. Keep `CRON_SECRET` unset in Preview until the operator deliberately configures it.
6. Only after explicit approval, configure the required Preview environment variables and manually invoke the authenticated endpoint for a controlled test.
7. Production requires a separate approval, migration reconciliation, deployment plan and legal review.

The Vercel cron is configured for 03:17 UTC daily. Vercel scheduled jobs run against Production deployments, not Preview deployments. The endpoint rejects requests without the configured bearer secret and remains a no-op unless `LUMAR_ADVERTISING_RETENTION_ENABLED` is exactly `true`.

## Important limitations

- The Preview migrations are applied, but no production migration for deduplication or event retention has been authorized or applied.
- The retention endpoint has not been activated; the Preview environment did not contain `CRON_SECRET` or `LUMAR_ADVERTISING_RETENTION_ENABLED` when checked.
- The retention HTTP endpoint's authentication gate was checked (unauthorized request returns HTTP 401); the authenticated HTTP execution path has not been enabled or exercised. The database function itself was tested transactionally.
- The HMAC visitor fingerprint is pseudonymous, not anonymous. Shared IP addresses/NAT can cause undercounting.
- The privacy notice is product wording, not a legal opinion. Confirm controller roles, lawful basis, balancing test, processor arrangements, retention disclosures and any additional obligations before production.
