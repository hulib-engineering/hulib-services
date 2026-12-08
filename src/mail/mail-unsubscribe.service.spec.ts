import { JwtService } from '@nestjs/jwt';
import { MailUnsubscribeService } from './mail-unsubscribe.service';

describe('MailUnsubscribeService', () => {
  const jwt = new JwtService({});
  const config = {
    getOrThrow: jest.fn(
      (key: string) =>
        ({
          'auth.secret': 'test-secret',
          'app.backendDomain': 'https://api.example.com',
          'app.apiPrefix': 'api',
        })[key],
    ),
  };
  const i18n = { t: jest.fn((key: string) => key) };
  let prisma: { user: { findUnique: jest.Mock; update: jest.Mock } };
  let service: MailUnsubscribeService;

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 7, languageCode: 'en' }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    service = new MailUnsubscribeService(
      jwt,
      config as never,
      prisma as never,
      i18n as never,
    );
  });

  const tokenOf = (url: string) =>
    decodeURIComponent(new URL(url).searchParams.get('token') ?? '');

  it('should build a versioned backend URL whose token opts the user out', async () => {
    const url = await service.createUrl(7);
    expect(url).toMatch(
      /^https:\/\/api\.example\.com\/api\/v1\/mail\/unsubscribe\?token=/,
    );

    const result = await service.unsubscribe(tokenOf(url));

    expect(result.ok).toBe(true);
    expect(result.html).toContain('unsubscribe.success.title');
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { emailDigestOptOut: true },
    });
  });

  it.each([
    ['missing token', undefined],
    ['garbage token', 'not-a-jwt'],
    [
      'token signed with another secret',
      jwt.sign(
        { userId: 7, purpose: 'unsubscribe-digest' },
        { secret: 'other' },
      ),
    ],
    [
      'token with another purpose',
      jwt.sign({ userId: 7, purpose: 'login' }, { secret: 'test-secret' }),
    ],
  ])('should reject a %s without touching the user', async (_, token) => {
    const result = await service.unsubscribe(token);

    expect(result.ok).toBe(false);
    expect(result.html).toContain('unsubscribe.invalid.title');
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('should reject a valid token for a user that no longer exists', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    const url = await service.createUrl(7);

    const result = await service.unsubscribe(tokenOf(url));

    expect(result.ok).toBe(false);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
