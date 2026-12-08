import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';

import { RoleEnum } from '@roles/roles.enum';
import { PrismaService } from '@prisma-client/prisma-client.service';
import { StoryReviewsService } from '@story-reviews/story-reviews.service';
import { TopicsRepository } from '@topics/topics.repository';
import { User } from '@users/domain/user';
import { Topic } from '@topics/domain/topics';
import { AppConfig } from '@config/app-config.type';
import appConfig from '@config/app.config';

import { CreateStoryDto } from './dto/create-story.dto';
import { UpdateStoryDto } from './dto/update-story.dto';
import { StoryRepository } from './story.repository';
import { IPaginationOptions } from '@utils/types/pagination-options';
import { Story } from './domain/story';
import { FilterStoryDto, SortStoryDto } from './dto/find-all-stories.dto';
import { PublishStatus } from './status.enum';

import { NotificationsService } from '../notifications/notifications.service';
import { NotificationTypeEnum } from '../notifications/notification-type.enum';
import { FileDto } from '@files/dto/file.dto';
import fileConfig from '@files/config/file.config';
import { FileConfig, FileDriver } from '@files/config/file-config.type';
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { FileType } from '@files/domain/file';
import { StoryQueryTypeEnum } from '@stories/story-query-type.enum';
import { omit } from 'lodash';
import { Prisma } from '@prisma/client';
import { CacheService } from '../cache/cache.service';
import { InjectQueue } from '@nestjs/bull';
import { NewStoriesEmailService } from './new-stories-email.service';
import { Queue } from 'bull';

@Injectable()
export class StoriesService {
  private readonly logger = new Logger(StoriesService.name);
  private readonly storyActionThrottleTtl = 5 * 60_000;
  private readonly debugLogger = new Logger('DEBUG-TEMP-StoriesService');

  constructor(
    private readonly storiesRepository: StoryRepository,
    private readonly storyReviewService: StoryReviewsService,
    private readonly topicsRepository: TopicsRepository,
    private readonly notifsService: NotificationsService,
    private readonly cacheService: CacheService,
    private prisma: PrismaService,
    @InjectQueue('mail') private readonly mailQueue: Queue,
    private readonly newStoriesEmail: NewStoriesEmailService,
  ) {}

  async create(userId: User['id'], createStoriesDto: CreateStoryDto) {
    const { topics } = createStoriesDto;
    let topicsEntities: any[] = [];
    if (topics && topics.length > 0) {
      topicsEntities = await this.topicsRepository.findByIds(
        topics.map((t: Topic) => t.id),
      );
    }

    const newStory = await this.storiesRepository.create({
      ...createStoriesDto,
      publishStatus:
        createStoriesDto.publishStatus ?? PublishStatus[PublishStatus.pending],
      humanBook: { id: Number(userId) } as User,
      topics: topicsEntities,
    });

    await this.enqueueAdminStoryMail(
      newStory.id,
      newStory.title,
      createStoriesDto.publishStatus,
    );

    await this.notifyAdminOfStory(
      Number(userId),
      newStory.id,
      NotificationTypeEnum.publishStory,
    );

    void this.enqueueStoryMail('story-submitted', newStory.humanBook.email, {
      fullName: newStory.humanBook.fullName || '',
      storyTitle: newStory.title,
      storyId: newStory.id,
    });

    return newStory;
  }

  private async enqueueStoryMail(
    jobName: string,
    email: string | null | undefined,
    data: Record<string, unknown>,
  ): Promise<void> {
    if (!email) return;

    try {
      await this.mailQueue.add(jobName, {
        to: email,
        data,
      });
    } catch (error) {
      this.logger.error(
        `Failed to enqueue ${jobName} email for ${email}: ${
          error instanceof Error ? error.message : String(error)
        }`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private async notifyAdminOfStory(
    userId: number,
    storyId: number,
    type: NotificationTypeEnum,
  ): Promise<void> {
    try {
      const adminId = await this.notifsService.getAdminId();
      if (adminId) {
        await this.notifsService.pushNoti({
          senderId: userId,
          recipientId: adminId,
          type,
          ...(type === NotificationTypeEnum.publishStory
            ? { relatedEntityId: storyId }
            : {}),
        });
      }
    } catch (error) {
      this.logger.error(
        `Failed to notify admin of story ${storyId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async enqueueAdminStoryMail(
    storyId: number,
    storyTitle: string,
    publishStatus?: string,
  ): Promise<void> {
    if (publishStatus && publishStatus !== PublishStatus[PublishStatus.pending])
      return;
    try {
      await this.mailQueue.add(
        'story-submitted-admin',
        { storyId, storyTitle },
        {
          attempts: 3,
          backoff: { type: 'exponential', delay: 5000 },
        },
      );
    } catch (error) {
      this.logger.error(
        `Failed to enqueue admin story email for story ${storyId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async createFirst(userId: User['id'], createStoriesDto: CreateStoryDto) {
    let topicsEntities: Topic[] = [];
    if (createStoriesDto.topics && createStoriesDto.topics.length > 0) {
      topicsEntities = await this.topicsRepository.findByIds(
        createStoriesDto.topics.map((t: Topic) => t.id),
      );
    }
    const newStory = await this.storiesRepository.create({
      ...createStoriesDto,
      publishStatus:
        createStoriesDto.publishStatus ?? PublishStatus[PublishStatus.pending],
      humanBook: { id: Number(userId) } as User,
      topics: topicsEntities,
    });

    await this.enqueueAdminStoryMail(
      newStory.id,
      newStory.title,
      createStoriesDto.publishStatus,
    );

    await this.notifyAdminOfStory(
      Number(userId),
      newStory.id,
      NotificationTypeEnum.account,
    );

    void this.enqueueStoryMail('story-submitted', newStory.humanBook.email, {
      fullName: newStory.humanBook.fullName || '',
      storyTitle: newStory.title,
      storyId: newStory.id,
    });

    return newStory;
  }

  async findAllWithCountAndPagination({
    paginationOptions,
    filterOptions,
    sortOptions,
    currentUserId,
  }: {
    paginationOptions: IPaginationOptions;
    filterOptions?: FilterStoryDto;
    sortOptions?: SortStoryDto[];
    currentUserId?: User['id'];
  }) {
    const result =
      filterOptions?.type === StoryQueryTypeEnum.MOST_POPULAR
        ? await this.storiesRepository.findMostPopularWithCountAndPagination({
            paginationOptions: {
              page: paginationOptions.page,
              limit: paginationOptions.limit,
            },
          })
        : await this.storiesRepository.findAllWithCountAndPagination({
            paginationOptions: {
              page: paginationOptions.page,
              limit: paginationOptions.limit,
            },
            filterOptions,
            sortOptions,
            currentUserId: currentUserId ? Number(currentUserId) : undefined,
          });

    return {
      data: await Promise.all(
        (await this.attachStoryStats(result?.data ?? [])).map(async (story) => {
          const storyReview = await this.storyReviewService.getReviewsOverview(
            story.id,
          );

          return {
            ...story,
            cover: await this.transformFileUrl(story.cover),
            storyReview,
          };
        }),
      ),
      count: result?.count,
    };
  }

  async findOne(id: Story['id'], incrementView = true, viewerKey?: string) {
    const result = await this.prisma.story.findUnique({
      where: { id: Number(id) },
      include: {
        topics: {
          include: {
            topic: true,
          },
        },
        humanBook: {
          omit: {
            deletedAt: true,
            genderId: true,
            roleId: true,
            statusId: true,
            photoId: true,
            password: true,
            createdAt: true,
            updatedAt: true,
          },
          include: {
            feedbackTos: true,
            _count: {
              select: {
                humanBookTopic: true,
              },
            },
          },
        },
        cover: true,
      },
    });

    if (!result || result.publishStatus === PublishStatus.deleted) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          story: 'storyNotFound',
        },
      });
    }

    const humanBookRating = Number(
      (
        result.humanBook.feedbackTos.reduce(
          (total, feedback) => total + feedback.rating,
          0,
        ) / result.humanBook.feedbackTos.length
      ).toFixed(1),
    );

    const coverWithUrl = result.cover
      ? await this.transformFileUrl(result.cover)
      : null;

    const storyReview = await this.storyReviewService.getReviewsOverview(id);
    const [storyCounterRecord] = await this.prisma.$queryRaw<
      {
        shareCount: number;
        sharedUserIds: number[];
        likeCount: number;
        likedUserIds: number[];
      }[]
    >`
      SELECT "shareCount", "sharedUserIds", "likeCount", "likedUserIds"
      FROM "story"
      WHERE "id" = ${Number(id)}
    `;
    const shouldIncrementView =
      incrementView && (await this.shouldIncrementStoryView(id, viewerKey));
    const viewCount = shouldIncrementView
      ? (
          await this.prisma.story.update({
            where: { id: Number(id) },
            data: {
              viewCount: {
                increment: 1,
              },
            },
            select: {
              viewCount: true,
            },
          })
        ).viewCount
      : result.viewCount;

    const humanBookCount = result.humanBook._count;
    const humanBookWithoutFeedback = omit(result.humanBook, [
      'feedbackTos',
      '_count',
    ]);

    const storyWithoutInternalCount = omit(result, [
      'viewCount',
      'shareCount',
      'likeCount',
    ]);
    const sharedUserIds = storyCounterRecord?.sharedUserIds ?? [];
    const likedUserIds = storyCounterRecord?.likedUserIds ?? [];

    return {
      ...storyWithoutInternalCount,
      storyReview,
      viewCount,
      shareCount: sharedUserIds.length,
      sharedUserIds,
      likeCount: likedUserIds.length,
      likedUserIds,
      topics: result.topics?.map((nestedTopic) => nestedTopic.topic) || [],
      cover: coverWithUrl,
      humanBook: {
        ...humanBookWithoutFeedback,
        countTopics: humanBookCount.humanBookTopic,
        rating: humanBookRating,
      },
    };
  }
  private async shouldIncrementStoryView(
    storyId: Story['id'],
    viewerKey?: string,
  ): Promise<boolean> {
    if (!viewerKey) return true;

    const cacheParams = {
      key: 'StoryViewThrottle' as const,
      args: [String(storyId), viewerKey],
    };

    try {
      const alreadyCounted = await this.cacheService.get<boolean>(cacheParams);
      if (alreadyCounted) return false;

      await this.cacheService.set(cacheParams, true, {
        ttl: this.storyActionThrottleTtl,
      });
      return true;
    } catch {
      return true;
    }
  }

  async update(
    id: Story['id'],
    updateStoriesDto: UpdateStoryDto,
    currentUser?: { id?: number; roleId?: number },
  ) {
    const story = await this.findOne(id, false);

    if (!story) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          story: 'storyNotFound',
        },
      });
    }

    const isAdmin = currentUser?.roleId === RoleEnum.admin;

    if (!isAdmin && Number(story.humanBookId) !== Number(currentUser?.id)) {
      throw new ForbiddenException({
        status: HttpStatus.FORBIDDEN,
        errors: {
          story: 'onlyOwnerCanUpdateStory',
        },
      });
    }

    // Approving/rejecting a story is an admin-only decision (it also
    // promotes the owner to Huber on approval) — an owner editing their own
    // draft must never be able to flip this themselves.
    if (
      !isAdmin &&
      updateStoriesDto.publishStatus &&
      ['published', 'rejected'].includes(updateStoriesDto.publishStatus)
    ) {
      throw new ForbiddenException({
        status: HttpStatus.FORBIDDEN,
        errors: {
          story: 'onlyAdminCanReviewStory',
        },
      });
    }

    let topicsEntities: Topic[] = [];
    if (updateStoriesDto.topics) {
      topicsEntities = await this.topicsRepository.findByIds(
        updateStoriesDto.topics.map((t: Topic) => t.id),
      );
    }

    const updated = await this.storiesRepository.update(id, {
      ...updateStoriesDto,
      ...(topicsEntities.length > 0 ? { topics: topicsEntities } : {}),
    });

    if (
      updateStoriesDto.publishStatus === 'pending' &&
      story.publishStatus !== PublishStatus.pending
    ) {
      await this.enqueueAdminStoryMail(
        id,
        updateStoriesDto.title ?? story.title,
        'pending',
      );
    }

    if (
      !!updateStoriesDto.publishStatus &&
      updateStoriesDto.publishStatus === 'published'
    ) {
      const adminId = await this.notifsService.getAdminId();
      if (adminId) {
        await this.notifsService.pushNoti({
          senderId: adminId,
          recipientId: Number(story.humanBookId),
          type: NotificationTypeEnum.publishStory,
          relatedEntityId: story.id,
        });
      }

      const wasAlreadyHuber = !!story.humanBook?.huberSince;

      await this.prisma.$executeRaw`
        UPDATE "user"
        SET "roleId" = 2,
            "approval" = 'Approved',
            "huberSince" = COALESCE("huberSince", CURRENT_TIMESTAMP)
        WHERE "id" = ${Number(story.humanBookId)}
      `;

      if (story.humanBook?.email) {
        await this.mailQueue.add('story-approved', {
          to: story.humanBook.email,
          data: {
            fullName: story.humanBook.fullName || '',
            storyTitle: story.title,
            storyId: story.id,
          },
        });

        if (!wasAlreadyHuber) {
          await this.mailQueue.add('welcome-huber', {
            to: story.humanBook.email,
            data: {
              fullName: story.humanBook.fullName || '',
            },
          });
        }
      }

      await this.newStoriesEmail.announceIfReady();
    }

    if (
      !!updateStoriesDto.publishStatus &&
      updateStoriesDto.publishStatus === 'rejected'
    ) {
      if (story.humanBook?.email) {
        await this.mailQueue.add('story-rejected', {
          to: story.humanBook.email,
          data: {
            fullName: story.humanBook.fullName || '',
            storyTitle: story.title,
            storyId: story.id,
            rejectReason: updateStoriesDto.rejectionReason,
          },
        });
      }

      const adminId = await this.notifsService.getAdminId();
      if (adminId) {
        await this.notifsService.pushNoti({
          senderId: adminId,
          recipientId: Number(story.humanBookId),
          type: NotificationTypeEnum.rejectStory,
          relatedEntityId: story.id,
        });
      }
    }

    return updated;
  }

  remove(id: Story['id']) {
    return this.storiesRepository.update(id, {
      publishStatus: PublishStatus[PublishStatus.deleted] as string,
    });
  }

  async findDetailedStory(id: number): Promise<Story> {
    const story = await this.storiesRepository.findById(id);

    if (!story) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          story: 'storyNotFound',
        },
      });
    }

    return story;
  }

  async getTopics(storyId: number) {
    const topics = await this.storiesRepository.findRelatedTopics(storyId);
    if (!topics) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: { story: 'storyNotFound' },
      });
    }
    return topics;
  }

  async share(id: Story['id'], userId: number) {
    const [storyShareRecord] = await this.prisma.$queryRaw<
      { id: number; sharedUserIds: number[]; humanBookId: number }[]
    >`
      SELECT "id", "sharedUserIds", "humanBookId"
      FROM "story"
      WHERE "id" = ${Number(id)}
        AND "publishStatus" <> ${PublishStatus.deleted}
    `;

    if (!storyShareRecord) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          story: 'storyNotFound',
        },
      });
    }

    if ((storyShareRecord.sharedUserIds ?? []).includes(Number(userId))) {
      throw new ConflictException({
        status: HttpStatus.CONFLICT,
        errors: {
          story: 'alreadyShared',
        },
      });
    }

    const [updatedStory] = await this.prisma.$queryRaw<
      {
        id: number;
        shareCount: number;
        sharedUserIds: number[];
      }[]
    >`
      WITH updated AS (
        SELECT array_append(COALESCE("sharedUserIds", ARRAY[]::INTEGER[]), ${Number(userId)}) AS "sharedUserIds"
        FROM "story"
        WHERE "id" = ${Number(id)}
          AND "publishStatus" <> ${PublishStatus.deleted}
      )
      UPDATE "story"
      SET "sharedUserIds" = updated."sharedUserIds",
          "shareCount" = cardinality(updated."sharedUserIds"),
          "updatedAt" = CURRENT_TIMESTAMP
      FROM updated
      WHERE "id" = ${Number(id)}
      RETURNING "id", "shareCount", "story"."sharedUserIds"
    `;

    if (!updatedStory) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          story: 'storyNotFound',
        },
      });
    }

    // notify the huber that their story was shared
    await this.notifsService.pushNoti({
      senderId: Number(userId),
      recipientId: storyShareRecord.humanBookId,
      type: NotificationTypeEnum.shareStory,
      relatedEntityId: updatedStory.id,
    });

    return {
      id: updatedStory.id,
      sharedUserIds: updatedStory.sharedUserIds ?? [],
      shareCount: (updatedStory.sharedUserIds ?? []).length,
    };
  }

  async like(id: Story['id'], type: 'up' | 'down' = 'up', userId: number) {
    const [storyLikeRecord] = await this.prisma.$queryRaw<
      { id: number; likedUserIds: number[]; humanBookId: number }[]
    >`
      SELECT "id", "likedUserIds", "humanBookId"
      FROM "story"
      WHERE "id" = ${Number(id)}
        AND "publishStatus" <> ${PublishStatus.deleted}
    `;

    if (!storyLikeRecord) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          story: 'storyNotFound',
        },
      });
    }

    const likedUserIds = storyLikeRecord.likedUserIds ?? [];
    const isLiked = likedUserIds.includes(Number(userId));

    if (type === 'up' && isLiked) {
      throw new ConflictException({
        status: HttpStatus.CONFLICT,
        errors: {
          story: 'alreadyLiked',
        },
      });
    }

    if (type === 'down' && !isLiked) {
      throw new ConflictException({
        status: HttpStatus.CONFLICT,
        errors: {
          story: 'notLiked',
        },
      });
    }

    const [updatedStory] = await this.prisma.$queryRaw<
      { id: number; likeCount: number; likedUserIds: number[] }[]
    >`
      WITH updated AS (
        SELECT CASE
            WHEN ${type} = 'up'
            THEN array_append(COALESCE("likedUserIds", ARRAY[]::INTEGER[]), ${Number(userId)})
            WHEN ${type} = 'down'
            THEN array_remove(COALESCE("likedUserIds", ARRAY[]::INTEGER[]), ${Number(userId)})
            ELSE COALESCE("likedUserIds", ARRAY[]::INTEGER[])
          END AS "likedUserIds"
        FROM "story"
        WHERE "id" = ${Number(id)}
          AND "publishStatus" <> ${PublishStatus.deleted}
      )
      UPDATE "story"
      SET "likedUserIds" = updated."likedUserIds",
          "likeCount" = cardinality(updated."likedUserIds"),
          "updatedAt" = CURRENT_TIMESTAMP
      FROM updated
      WHERE "id" = ${Number(id)}
      RETURNING "id", "likeCount", "story"."likedUserIds"
    `;

    if (!updatedStory) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          story: 'storyNotFound',
        },
      });
    }

    // notify the huber on a new like only, not on unlike
    if (type === 'up') {
      await this.notifsService.pushNoti({
        senderId: Number(userId),
        recipientId: storyLikeRecord.humanBookId,
        type: NotificationTypeEnum.reactStory,
        relatedEntityId: updatedStory.id,
      });
    }

    return {
      id: updatedStory.id,
      likedUserIds: updatedStory.likedUserIds ?? [],
      likeCount: (updatedStory.likedUserIds ?? []).length,
    };
  }

  private async getStoryCounter(id: Story['id']) {
    const [storyCounterRecord] = await this.prisma.$queryRaw<
      {
        id: number;
        shareCount: number;
        sharedUserIds: number[];
        likeCount: number;
        likedUserIds: number[];
      }[]
    >`
      SELECT "id", "shareCount", "sharedUserIds", "likeCount", "likedUserIds"
      FROM "story"
      WHERE "id" = ${Number(id)}
        AND "publishStatus" <> ${PublishStatus.deleted}
    `;

    if (!storyCounterRecord) {
      throw new UnprocessableEntityException({
        status: HttpStatus.UNPROCESSABLE_ENTITY,
        errors: {
          story: 'storyNotFound',
        },
      });
    }

    return {
      id: storyCounterRecord.id,
      sharedUserIds: storyCounterRecord.sharedUserIds ?? [],
      likedUserIds: storyCounterRecord.likedUserIds ?? [],
      shareCount: (storyCounterRecord.sharedUserIds ?? []).length,
      likeCount: (storyCounterRecord.likedUserIds ?? []).length,
    };
  }

  private async shouldProcessUserStoryAction({
    cacheKey,
    storyId,
    userId,
    args = [],
  }: {
    cacheKey: 'StoryShareThrottle' | 'StoryLikeThrottle';
    storyId: Story['id'];
    userId?: number;
    args?: string[];
  }): Promise<boolean> {
    if (!userId) return true;

    const cacheParams = {
      key: cacheKey,
      args: [String(storyId), String(userId), ...args],
    };

    try {
      const alreadyProcessed =
        await this.cacheService.get<boolean>(cacheParams);
      if (alreadyProcessed) return false;

      await this.cacheService.set(cacheParams, true, {
        ttl: this.storyActionThrottleTtl,
      });
      return true;
    } catch {
      return true;
    }
  }

  // For Prisma pipe only
  private async transformFileUrl(
    file?: FileType | null,
  ): Promise<FileDto | null | undefined> {
    if (!file) return file;

    const config = fileConfig() as FileConfig;

    if (config.driver === FileDriver.LOCAL) {
      file.path = (appConfig() as AppConfig).backendDomain + file.path;
    } else if (
      [FileDriver.S3, FileDriver.S3_PRESIGNED].includes(config.driver)
    ) {
      if (!file.path) {
        throw new BadRequestException('Missing file path for S3 object.');
      }

      const s3 = new S3Client({
        region: config.awsS3Region ?? '',
        credentials: {
          accessKeyId: config.accessKeyId ?? '',
          secretAccessKey: config.secretAccessKey ?? '',
        },
      });

      const command = new GetObjectCommand({
        Bucket: config.awsDefaultS3Bucket,
        Key: file.path,
      });

      file.path = await getSignedUrl(s3, command, { expiresIn: 3600 });
    }

    return file;
  }

  private async attachStoryStats(stories: Story[]): Promise<Story[]> {
    const storyIds = stories.map((story) => story.id);
    if (!storyIds.length) return stories;

    const storyStats = await this.prisma.story.findMany({
      where: {
        id: {
          in: storyIds,
        },
      },
      select: {
        id: true,
        viewCount: true,
      },
    });

    const viewCountByStoryId = new Map(
      storyStats.map((item) => [item.id, item.viewCount]),
    );
    const storyCounterRows = await this.prisma.$queryRaw<
      {
        id: number;
        shareCount: number;
        sharedUserIds: number[];
        likeCount: number;
        likedUserIds: number[];
      }[]
    >`
      SELECT "id", "shareCount", "sharedUserIds", "likeCount", "likedUserIds"
      FROM "story"
      WHERE "id" IN (${Prisma.join(storyIds)})
    `;
    const sharedUserIdsByStoryId = new Map(
      storyCounterRows.map((item) => [item.id, item.sharedUserIds]),
    );
    const likedUserIdsByStoryId = new Map(
      storyCounterRows.map((item) => [item.id, item.likedUserIds]),
    );

    return stories.map((story) => {
      const storyWithoutInternalCount = omit(story, [
        'viewCount',
        'shareCount',
        'sharedUserIds',
        'likeCount',
        'likedUserIds',
      ]);

      return {
        ...storyWithoutInternalCount,
        viewCount: Number(viewCountByStoryId.get(story.id) ?? 0),
        sharedUserIds: sharedUserIdsByStoryId.get(story.id) ?? [],
        likedUserIds: likedUserIdsByStoryId.get(story.id) ?? [],
        shareCount: (sharedUserIdsByStoryId.get(story.id) ?? []).length,
        likeCount: (likedUserIdsByStoryId.get(story.id) ?? []).length,
      };
    });
  }

  async getContestParticipants(
    topicName: string,
    page?: number,
    limit?: number,
  ) {
    const normalizedTopicName =
      topicName.trim().replace(/\s+/g, ' ') || 'Khoảnh khắc';
    const skip = page && limit ? (page - 1) * limit : undefined;
    const take = limit;
    const topicRows = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT id
      FROM topics
      WHERE unaccent(lower(name)) LIKE '%' || unaccent(lower(${normalizedTopicName})) || '%'
    `;
    const topicIds = topicRows.map((topic) => topic.id);

    if (topicIds.length === 0) {
      if (page && limit) {
        return {
          data: [],
          total: 0,
          page,
          limit,
          totalPages: 0,
        };
      }

      return [];
    }

    const topicFilter = { topicId: { in: topicIds } };

    const users = await this.prisma.user.findMany({
      skip,
      take,
      where: {
        stories: {
          some: {
            topics: {
              some: topicFilter,
            },
          },
        },
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        bio: true,
        phoneNumber: true,
        stories: {
          where: {
            topics: {
              some: topicFilter,
            },
          },
          select: {
            id: true,
            title: true,
            abstract: true,
            createdAt: true,
            likeCount: true,
            shareCount: true,
          },
        },
      },
    });

    if (page && limit) {
      const total = await this.prisma.user.count({
        where: {
          stories: {
            some: {
              topics: {
                some: topicFilter,
              },
            },
          },
        },
      });
      return {
        data: users,
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      };
    }

    return users;
  }
}
