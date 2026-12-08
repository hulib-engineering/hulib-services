import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bull';
import { Prisma } from '@prisma/client';
import { Queue } from 'bull';
import { PrismaService } from '@prisma-client/prisma-client.service';
import { MailUnsubscribeService } from '@mail/mail-unsubscribe.service';
import { NewStoriesMail } from '@mail/interfaces/mail-data.interface';
import { RoleEnum } from '@roles/roles.enum';
import { StatusEnum } from '@statuses/statuses.enum';
import { PublishStatus } from './status.enum';

export const NEW_STORIES_BATCH_SIZE = 5;

@Injectable()
export class NewStoriesEmailService {
  private readonly logger = new Logger(NewStoriesEmailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly unsubscribeService: MailUnsubscribeService,
    @InjectQueue('mail') private readonly mailQueue: Queue,
  ) {}

  /**
   * Emails every active Liber/Huber once 5 published stories have not been
   * announced yet. Never throws: a mail problem must not fail the publish.
   * Returns the number of emails queued.
   */
  async announceIfReady(): Promise<number> {
    try {
      // RETURNING has no order; keep publish order in the email.
      const stories = (await this.claimBatch()).sort((a, b) => a.id - b.id);
      if (stories.length < NEW_STORIES_BATCH_SIZE) return 0;

      const users = await this.prisma.user.findMany({
        where: {
          roleId: { in: [RoleEnum.humanBook, RoleEnum.reader] },
          statusId: { in: [StatusEnum.active, StatusEnum.under_warning] },
          deletedAt: null,
          email: { not: null },
          emailDigestOptOut: false,
        },
        select: { id: true, email: true, fullName: true, languageCode: true },
      });

      // shortcut: stories are marked announced before the jobs are queued, so a
      // Redis failure here loses this batch's email; add an outbox if that matters.
      const jobs = await Promise.all(
        users.map(async (user) => {
          const data: NewStoriesMail = {
            to: user.email as string,
            fullName: user.fullName || 'HuLib',
            locale: user.languageCode,
            unsubscribeUrl: await this.unsubscribeService.createUrl(user.id),
            stories,
          };
          return {
            name: 'new-stories',
            data,
            opts: {
              attempts: 3,
              backoff: { type: 'exponential', delay: 60_000 },
              removeOnComplete: true,
            },
          };
        }),
      );
      await this.mailQueue.addBulk(jobs);

      this.logger.log(
        `New stories email queued for ${jobs.length} users (stories ${stories
          .map((s) => s.id)
          .join(', ')})`,
      );
      return jobs.length;
    } catch (error) {
      this.logger.error(
        `New stories email failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return 0;
    }
  }

  /**
   * Atomically marks the 5 oldest un-announced published stories as announced,
   * only when all 5 exist. SKIP LOCKED stops two concurrent publishes from
   * claiming the same batch.
   */
  private claimBatch(): Promise<Array<{ id: number; title: string }>> {
    return this.prisma.$queryRaw<Array<{ id: number; title: string }>>(
      Prisma.sql`
        WITH batch AS (
          SELECT "id" FROM "story"
          WHERE "publishStatus" = ${PublishStatus.published} AND "announcedAt" IS NULL
          ORDER BY "id"
          LIMIT ${NEW_STORIES_BATCH_SIZE}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE "story" SET "announcedAt" = CURRENT_TIMESTAMP
        WHERE "id" IN (SELECT "id" FROM batch)
          AND (SELECT COUNT(*) FROM batch) = ${NEW_STORIES_BATCH_SIZE}
        RETURNING "id", "title"
      `,
    );
  }
}
