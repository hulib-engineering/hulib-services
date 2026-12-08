Result: feat: Send weekly story activity digest to Hubers

What changed
prisma/schema.prisma, prisma/migrations/20261206090000_add_email_digest_opt_out: new `user.emailDigestOptOut` flag (default false)
src/notifications/notification-type.enum.ts: new `weeklyStoryDigest` notification type (totals stored as JSON in `extraNote`)
src/mail/mail-unsubscribe.service.ts, src/mail/mail-unsubscribe.controller.ts: signed unsubscribe link + public `GET|POST /api/v1/mail/unsubscribe?token=` that sets the opt-out flag and shows a vi/en page
src/i18n/{vi,en}/unsubscribe.json: unsubscribe page texts
src/stories/weekly-story-digest.service.ts: per-story weekly activity query + Saturday 20:00 (Asia/Ho_Chi_Minh) cron that sends the webapp noti and queues the email
src/mail/mail.service.ts, mail.processor.ts, mail-preview.controller.ts, mail-templates/weekly-story-digest.hbs, src/i18n/{vi,en}/weekly-story-digest.json: digest email (PM template, one block per active story, List-Unsubscribe headers) + preview at `GET /api/mail/preview/weekly-story-digest?lang=vi|en`
src/mail/interfaces/mail-data.interface.ts: `WeeklyStoryDigestMail` job payload type
*.spec.ts: unit tests for grouping, cron (dedupe, opt-out, no email, failures, no admin), unsubscribe tokens, email rendering in vi/en

What was done

Every Saturday 20:00 VN time, each Huber whose published stories got likes, comments/reviews or shares in the past 7 days gets one webapp notification with the totals and one email listing only the stories with activity. Likes count distinct people. Hubers who unsubscribed still get the webapp notification but no email. Running the job twice in a week does not send twice. Existing realtime like/share/review notifications are unchanged.

Notes / follow-up
- FE (hulib repo) must add the `weeklyStoryDigest` type (text: "Tuần này câu chuyện của bạn có X lượt thích, Y bình luận, Z lượt chia sẻ 💙", data in `extraNote`); until then the noti renders with the default card.
- Sub-task 7 partly done: the query was run read-only against the test DB (window 2026-08-23 → 2026-08-30) and counts matched manual SQL. A full run that writes notifications and sends mail was not done: Docker/maildev is not running and it would write to the shared test DB. To check: start maildev, set `MAIL_HOST=localhost`, then call `sendWeeklyDigest()` or open the preview route.
- Hearts were dropped from the digest (PM decision): the email shows only likes, comments and shares.
- Comments = `reviewStory` notifications; the pre-session presurvey also creates one (empty review), so it counts too.
- Email subject is not in the PM template; used "Hoạt động câu chuyện tuần này của bạn 💙" / "Your weekly story activity 💙" — confirm with PM.
- Migration must be deployed to staging/prod (`prisma migrate deploy`) before release.
