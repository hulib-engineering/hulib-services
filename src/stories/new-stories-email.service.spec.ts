import { RoleEnum } from '@roles/roles.enum';
import { StatusEnum } from '@statuses/statuses.enum';
import {
  NEW_STORIES_BATCH_SIZE,
  NewStoriesEmailService,
} from './new-stories-email.service';

const stories = Array.from({ length: NEW_STORIES_BATCH_SIZE }, (_, i) => ({
  id: i + 1,
  title: `Story ${i + 1}`,
}));

const setup = (claimed: typeof stories) => {
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue(claimed),
    user: {
      findMany: jest.fn().mockResolvedValue([
        { id: 10, email: 'a@x.com', fullName: 'An', languageCode: 'vi' },
        { id: 11, email: 'b@x.com', fullName: null, languageCode: 'en' },
      ]),
    },
  };
  const unsubscribe = {
    createUrl: jest.fn((id: number) => Promise.resolve(`https://u/${id}`)),
  };
  const mailQueue = { addBulk: jest.fn().mockResolvedValue([]) };
  const service = new NewStoriesEmailService(
    prisma as never,
    unsubscribe as never,
    mailQueue as never,
  );
  return { service, prisma, mailQueue };
};

describe('NewStoriesEmailService.announceIfReady', () => {
  it('should do nothing while fewer than 5 stories are waiting', async () => {
    const { service, prisma, mailQueue } = setup([]);

    await expect(service.announceIfReady()).resolves.toBe(0);

    expect(prisma.user.findMany).not.toHaveBeenCalled();
    expect(mailQueue.addBulk).not.toHaveBeenCalled();
  });

  it('should claim only a full batch of unannounced published stories', async () => {
    const { service, prisma } = setup([]);

    await service.announceIfReady();

    const sql = prisma.$queryRaw.mock.calls[0][0];
    expect(sql.sql).toContain('"announcedAt" IS NULL');
    expect(sql.sql).toContain('FOR UPDATE SKIP LOCKED');
    expect(sql.values).toEqual(
      expect.arrayContaining([NEW_STORIES_BATCH_SIZE]),
    );
  });

  it('should queue one email per active Liber/Huber who has not opted out', async () => {
    const { service, prisma, mailQueue } = setup(stories);

    await expect(service.announceIfReady()).resolves.toBe(2);

    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          roleId: { in: [RoleEnum.humanBook, RoleEnum.reader] },
          statusId: { in: [StatusEnum.active, StatusEnum.under_warning] },
          deletedAt: null,
          email: { not: null },
          emailDigestOptOut: false,
        },
      }),
    );
    const jobs = mailQueue.addBulk.mock.calls[0][0];
    expect(jobs).toHaveLength(2);
    expect(jobs[0]).toMatchObject({
      name: 'new-stories',
      data: {
        to: 'a@x.com',
        fullName: 'An',
        locale: 'vi',
        unsubscribeUrl: 'https://u/10',
        stories,
      },
      opts: { attempts: 3 },
    });
    expect(jobs[1].data).toMatchObject({ fullName: 'HuLib', locale: 'en' });
  });

  it('should log and swallow errors so publishing never fails', async () => {
    const { service, mailQueue } = setup(stories);
    mailQueue.addBulk.mockRejectedValue(new Error('redis down'));

    await expect(service.announceIfReady()).resolves.toBe(0);
  });
});
