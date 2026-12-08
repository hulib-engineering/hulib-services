import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { Queue } from 'bull';
import { PrismaService } from '@prisma-client/prisma-client.service';
import { MailUnsubscribeService } from '@mail/mail-unsubscribe.service';
import { WeeklyStoryDigestMail } from '@mail/interfaces/mail-data.interface';
import { NotificationsService } from '../notifications/notifications.service';
import { NotificationTypeEnum } from '../notifications/notification-type.enum';
import { StatusEnum } from '@statuses/statuses.enum';
import { PublishStatus } from './status.enum';

export type StoryActivity = {
  likes: number;
  comments: number;
  shares: number;
};

export type HuberWeeklyDigest = {
  huber: {
    id: number;
    fullName: string | null;
    email: string | null;
    languageCode: string;
    emailDigestOptOut: boolean;
  };
  stories: Array<{ id: number; title: string } & StoryActivity>;
  totals: StoryActivity;
};

type ActivityRow = {
  storyId: number;
  title: string;
  huberId: number;
  fullName: string | null;
  email: string | null;
  languageCode: string;
  emailDigestOptOut: boolean;
} & StoryActivity;

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class WeeklyStoryDigestService {
  private readonly logger = new Logger(WeeklyStoryDigestService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly unsubscribeService: MailUnsubscribeService,
    @InjectQueue('mail') private readonly mailQueue: Queue,
  ) {}

  // Every Saturday 20:00 VN time, covering the 7 days before the run.
  @Cron('0 20 * * 6', {
    timeZone: 'Asia/Ho_Chi_Minh',
    waitForCompletion: true,
  })
  async sendWeeklyDigest(now = new Date()): Promise<number> {
    const adminId = await this.notificationsService.getAdminId();
    if (!adminId) {
      this.logger.warn('Weekly digest skipped: no admin to send from');
      return 0;
    }

    const digests = await this.collectActivity(
      new Date(now.getTime() - 7 * DAY_MS),
      now,
    );
    // A 6-day lookback dedupes re-runs without catching last week's digest.
    const alreadySent = new Set(
      (
        await this.prisma.notification.findMany({
          where: {
            notificationType: NotificationTypeEnum.weeklyStoryDigest,
            createdAt: { gte: new Date(now.getTime() - 6 * DAY_MS) },
            recipientId: { in: digests.map((d) => d.huber.id) },
          },
          select: { recipientId: true },
        })
      ).map((n) => n.recipientId),
    );

    let sent = 0;
    for (const digest of digests) {
      if (alreadySent.has(digest.huber.id)) continue;
      try {
        if (await this.sendOne(digest, adminId)) sent++;
      } catch (error) {
        this.logger.error(
          `Weekly digest failed for Huber ${digest.huber.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }
    this.logger.log(`Weekly digest sent to ${sent}/${digests.length} Hubers`);
    return sent;
  }

  private async sendOne(
    { huber, stories, totals }: HuberWeeklyDigest,
    adminId: number,
  ): Promise<boolean> {
    const created = await this.notificationsService.pushNotiAndWait({
      recipientId: huber.id,
      senderId: adminId,
      type: NotificationTypeEnum.weeklyStoryDigest,
      extraNote: JSON.stringify(totals),
    });
    if (!created) return false;
    if (!huber.email || huber.emailDigestOptOut) return true;

    const mail: WeeklyStoryDigestMail = {
      to: huber.email,
      fullName: huber.fullName || 'Huber',
      locale: huber.languageCode,
      unsubscribeUrl: await this.unsubscribeService.createUrl(huber.id),
      stories,
    };
    await this.mailQueue.add('weekly-story-digest', mail, {
      attempts: 3,
      backoff: { type: 'exponential', delay: 60_000 },
      removeOnComplete: true,
    });
    return true;
  }

  async collectActivity(from: Date, to: Date): Promise<HuberWeeklyDigest[]> {
    const rows = await this.prisma.$queryRaw<ActivityRow[]>(Prisma.sql`
      WITH events AS (
        SELECT n."relatedEntityId" AS "storyId",
               COUNT(DISTINCT n."senderId") FILTER (WHERE n."notificationType" = ${NotificationTypeEnum.reactStory}) AS likes,
               COUNT(*) FILTER (WHERE n."notificationType" = ${NotificationTypeEnum.reviewStory}) AS comments,
               COUNT(*) FILTER (WHERE n."notificationType" = ${NotificationTypeEnum.shareStory}) AS shares
        FROM "notification" n
        WHERE n."notificationType" IN (${NotificationTypeEnum.reactStory}, ${NotificationTypeEnum.reviewStory}, ${NotificationTypeEnum.shareStory})
          AND n."relatedEntityId" IS NOT NULL
          AND n."createdAt" >= ${from} AND n."createdAt" < ${to}
        GROUP BY n."relatedEntityId"
      )
      SELECT s."id" AS "storyId", s."title",
             u."id" AS "huberId", u."fullName", u."email", u."languageCode", u."emailDigestOptOut",
             COALESCE(e.likes, 0)::int AS likes,
             COALESCE(e.comments, 0)::int AS comments,
             COALESCE(e.shares, 0)::int AS shares
      FROM "story" s
      JOIN "user" u ON u."id" = s."humanBookId"
      JOIN events e ON e."storyId" = s."id"
      WHERE s."publishStatus" = ${PublishStatus.published}
        AND u."deletedAt" IS NULL
        AND u."statusId" IN (${StatusEnum.active}, ${StatusEnum.under_warning})
      ORDER BY u."id", s."id"
    `);

    return groupByHuber(rows);
  }
}

export function groupByHuber(rows: ActivityRow[]): HuberWeeklyDigest[] {
  const digests = new Map<number, HuberWeeklyDigest>();

  for (const row of rows) {
    if (row.likes + row.comments + row.shares === 0) continue;

    let digest = digests.get(row.huberId);
    if (!digest) {
      digest = {
        huber: {
          id: row.huberId,
          fullName: row.fullName,
          email: row.email,
          languageCode: row.languageCode,
          emailDigestOptOut: row.emailDigestOptOut,
        },
        stories: [],
        totals: { likes: 0, comments: 0, shares: 0 },
      };
      digests.set(row.huberId, digest);
    }

    const { likes, comments, shares } = row;
    digest.stories.push({
      id: row.storyId,
      title: row.title,
      likes,
      comments,
      shares,
    });
    digest.totals.likes += likes;
    digest.totals.comments += comments;
    digest.totals.shares += shares;
  }

  return [...digests.values()];
}
