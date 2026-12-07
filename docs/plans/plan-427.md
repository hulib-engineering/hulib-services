# Plan: feat: Send weekly story activity digest to Hubers

Issue: #427
Branch: feat/update-notification

## Sub-tasks

| # | Sub-task | Done condition |
| ----- | -------- | -------------- |
| 1 | DB: add `user.emailDigestOptOut` (Boolean, default false) + migration | Migration applies on test DB; `prisma generate` and build pass |
| 2 | Notification type `weeklyStoryDigest`: enum entry; totals stored in `extraNote` (JSON), `relatedEntityId = null`, sender = admin | `pushNoti` creates it and `GET /notifications` returns it |
| 3 | Unsubscribe: JWT signed with `AUTH_JWT_SECRET` (`{ userId, purpose: 'unsubscribe-digest' }`), public `GET /api/v1/mail/unsubscribe?token=` sets `emailDigestOptOut = true`, returns vi/en HTML page | Spec: valid token flips the flag; bad token or wrong purpose → 400 |
| 4 | Activity query: `WeeklyStoryDigestService.collectActivity(from, to)` → per-story likes (distinct likers) / comments / shares; skip deleted stories, inactive Hubers, zero-activity stories | Spec groups correctly; real run on test DB matches manual counts |
| 5 | Email: `weekly-story-digest.hbs` + i18n vi/en (no Hearts), `MailService.weeklyStoryDigest` with `List-Unsubscribe` header, `MailProcessor` handler, preview route | Preview renders vi and en; mail spec passes |
| 6 | Cron Saturday 20:00 Asia/Ho_Chi_Minh over previous 7 days: per Huber `pushNoti` + enqueue mail (skip mail when opted out / no email); skip Hubers that already got this week's digest | Spec covers skip / dedupe / opt-out |
| 7 | End-to-end check on test DB + maildev (trigger the cron method manually) | testhuber receives noti + email with correct counts |

## Decisions / risks
- FE is out of scope: until FE adds `weeklyStoryDigest`, the noti may render blank on the webapp; merge BE together with or after FE.
- Comments count `reviewStory` (includes post-meeting reviews). Hearts removed per PM.
- Dedupe relies on an existing digest noti in the current week, so re-runs and multiple instances are safe.
- Unsubscribe link points to `BACKEND_DOMAIN`; token has no expiry so old emails keep working.
- Opted-out users still get the webapp noti, only the email is skipped.
