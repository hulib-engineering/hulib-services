# Plan: "5 new stories" email to all users

## Goal
Each time 5 newly published stories accumulate, email every active Liber and Huber with the 5 titles (PM copy, vi/en) and an unsubscribe link. Email only, no webapp notification.

## Decisions (user, 2026-12-07)
- Recipients: users with role Liber (3) or Huber (2), status active or under_warning, not deleted, with an email, and `emailDigestOptOut = false`.
- Unsubscribe: **shared** with the Huber weekly digest. Same `emailDigestOptOut` flag and same `/api/v1/mail/unsubscribe` link; one click stops both emails.
- Trigger: right when an admin publishes the story that makes 5 un-announced published stories. No cron.

## Sub-tasks
| # | Change | Done when |
|---|--------|-----------|
| 1 | Migration: `story.announcedAt TIMESTAMP(6) NULL`; backfill `announcedAt = now()` for stories already published so the first email doesn't list old stories | `migrate deploy` passes on test DB |
| 2 | `NewStoriesEmailService.announceIfReady()`: one SQL statement claims the 5 oldest published, un-announced stories (`FOR UPDATE SKIP LOCKED`, only if exactly 5 are claimable) and sets `announcedAt`; then loads recipients and enqueues one `new-stories` mail job per user with `addBulk`. Never throws (logs instead) so a mail problem can't fail the admin's publish | Spec: <5 stories → nothing sent; 5 → one job per recipient; errors logged |
| 3 | Hook: `StoriesService.update` calls `announceIfReady()` after a story is published | Spec: publish calls it |
| 4 | Email: `new-stories.hbs` + i18n `new-stories.json` (vi/en), `MailService.newStories` with `List-Unsubscribe` headers, `MailProcessor` handler, preview `GET /api/mail/preview/new-stories?lang=` | Mail spec renders vi/en with titles, links and unsubscribe URL |
| 5 | Shared unsubscribe copy: unsubscribe page and weekly digest footer say "update emails from HuLib" instead of "weekly summary" | Text updated in vi/en |

## Edge cases
- Two admins publish at the same time: `SKIP LOCKED` lets only one of them claim the batch, so no double email.
- A story re-published after edit keeps its `announcedAt` and is not announced twice.
- Story unpublished/deleted before the batch fills: not counted (only `publishStatus = published`).
- Story links: `${FRONTEND_DOMAIN}/explore-story/<id>`; button: `${FRONTEND_DOMAIN}/explore-story`.

## Risks / to confirm
- **Sending volume**: test DB has ~462 recipients per batch. Gmail sending limits (~500/day personal, ~2000/day Workspace) can be hit if several batches happen in one day. Check the production sender's quota before release.
- Email subject was not in the PM copy; proposed vi "HuLib vừa có 5 câu chuyện mới dành cho bạn 💙", en "5 new stories on HuLib for you 💙". Needs PM confirmation.
- Shared unsubscribe changes the weekly digest footer copy too.
