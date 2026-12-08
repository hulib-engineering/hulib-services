import {
  groupByHuber,
  WeeklyStoryDigestService,
} from './weekly-story-digest.service';

const row = (
  overrides: Partial<Parameters<typeof groupByHuber>[0][number]>,
) => ({
  storyId: 1,
  title: 'Story',
  huberId: 10,
  fullName: 'Huber',
  email: 'huber@example.com',
  languageCode: 'vi',
  emailDigestOptOut: false,
  likes: 0,
  comments: 0,
  shares: 0,
  ...overrides,
});

describe('groupByHuber', () => {
  it('should group active stories per Huber and sum the totals', () => {
    const result = groupByHuber([
      row({ storyId: 1, likes: 3, comments: 1 }),
      row({ storyId: 2, shares: 2 }),
      row({ storyId: 3, huberId: 11, email: null, likes: 1 }),
    ]);

    expect(result).toHaveLength(2);
    expect(result[0].huber).toMatchObject({
      id: 10,
      email: 'huber@example.com',
    });
    expect(result[0].stories.map((s) => s.id)).toEqual([1, 2]);
    expect(result[0].totals).toEqual({
      likes: 3,
      comments: 1,
      shares: 2,
    });
    expect(result[1].huber).toMatchObject({ id: 11, email: null });
    expect(result[1].totals.likes).toBe(1);
  });

  it('should drop zero-activity stories and Hubers left with none', () => {
    const result = groupByHuber([
      row({ storyId: 1 }),
      row({ storyId: 2, huberId: 11, comments: 1 }),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].huber.id).toBe(11);
  });
});

const setup = (rows: ReturnType<typeof row>[]) => {
  const prisma = {
    $queryRaw: jest.fn().mockResolvedValue(rows),
    notification: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const notifications = {
    getAdminId: jest.fn().mockResolvedValue(1),
    pushNotiAndWait: jest.fn().mockResolvedValue(true),
  };
  const unsubscribe = {
    createUrl: jest.fn((id: number) => Promise.resolve(`https://u/${id}`)),
  };
  const mailQueue = { add: jest.fn().mockResolvedValue(undefined) };
  const service = new WeeklyStoryDigestService(
    prisma as never,
    notifications as never,
    unsubscribe as never,
    mailQueue as never,
  );
  return { service, prisma, notifications, mailQueue };
};

describe('WeeklyStoryDigestService.collectActivity', () => {
  it('should query the given window and group the rows', async () => {
    const { service, prisma } = setup([row({ likes: 2 })]);
    const from = new Date('2026-11-28T13:00:00Z');
    const to = new Date('2026-12-05T13:00:00Z');

    const result = await service.collectActivity(from, to);

    const sql = prisma.$queryRaw.mock.calls[0][0];
    expect(sql.values).toEqual(expect.arrayContaining([from, to]));
    expect(result[0].totals.likes).toBe(2);
  });
});

describe('WeeklyStoryDigestService.sendWeeklyDigest', () => {
  const now = new Date('2026-12-05T13:00:00Z');

  it('should notify each Huber and queue one email with their active stories', async () => {
    const { service, prisma, notifications, mailQueue } = setup([
      row({ storyId: 1, likes: 3 }),
      row({ storyId: 2, comments: 1 }),
    ]);

    await expect(service.sendWeeklyDigest(now)).resolves.toBe(1);

    const sql = prisma.$queryRaw.mock.calls[0][0];
    expect(sql.values).toEqual(
      expect.arrayContaining([new Date('2026-11-28T13:00:00Z'), now]),
    );
    expect(notifications.pushNotiAndWait).toHaveBeenCalledWith({
      recipientId: 10,
      senderId: 1,
      type: 'weeklyStoryDigest',
      extraNote: JSON.stringify({
        likes: 3,
        comments: 1,
        shares: 0,
      }),
    });
    expect(mailQueue.add).toHaveBeenCalledTimes(1);
    const [jobName, mail] = mailQueue.add.mock.calls[0];
    expect(jobName).toBe('weekly-story-digest');
    expect(mail).toMatchObject({
      to: 'huber@example.com',
      locale: 'vi',
      unsubscribeUrl: 'https://u/10',
    });
    expect(mail.stories.map((s: { id: number }) => s.id)).toEqual([1, 2]);
  });

  it('should skip Hubers that already got a digest in the last 6 days', async () => {
    const { service, prisma, notifications, mailQueue } = setup([
      row({ likes: 1 }),
    ]);
    prisma.notification.findMany.mockResolvedValue([{ recipientId: 10 }]);

    await expect(service.sendWeeklyDigest(now)).resolves.toBe(0);

    expect(
      prisma.notification.findMany.mock.calls[0][0].where.createdAt,
    ).toEqual({
      gte: new Date('2026-11-29T13:00:00Z'),
    });
    expect(notifications.pushNotiAndWait).not.toHaveBeenCalled();
    expect(mailQueue.add).not.toHaveBeenCalled();
  });

  it.each([
    ['opted out of digest emails', { emailDigestOptOut: true }],
    ['without an email', { email: null }],
  ])('should still notify but not email a Huber %s', async (_, overrides) => {
    const { service, notifications, mailQueue } = setup([
      row({ likes: 1, ...overrides }),
    ]);

    await expect(service.sendWeeklyDigest(now)).resolves.toBe(1);

    expect(notifications.pushNotiAndWait).toHaveBeenCalled();
    expect(mailQueue.add).not.toHaveBeenCalled();
  });

  it('should not email when the notification was not created', async () => {
    const { service, notifications, mailQueue } = setup([row({ likes: 1 })]);
    notifications.pushNotiAndWait.mockResolvedValue(false);

    await expect(service.sendWeeklyDigest(now)).resolves.toBe(0);
    expect(mailQueue.add).not.toHaveBeenCalled();
  });

  it('should keep going when one Huber fails', async () => {
    const { service, notifications } = setup([
      row({ huberId: 10, likes: 1 }),
      row({ huberId: 11, likes: 1 }),
    ]);
    notifications.pushNotiAndWait
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(true);

    await expect(service.sendWeeklyDigest(now)).resolves.toBe(1);
  });

  it('should do nothing without an admin sender', async () => {
    const { service, prisma, notifications } = setup([row({ likes: 1 })]);
    notifications.getAdminId.mockResolvedValue(null);

    await expect(service.sendWeeklyDigest(now)).resolves.toBe(0);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
