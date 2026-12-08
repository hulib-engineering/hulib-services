import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { I18nService } from 'nestjs-i18n';
import { PrismaService } from '@prisma-client/prisma-client.service';
import { AllConfigType } from '@config/config.type';

const UNSUBSCRIBE_PURPOSE = 'unsubscribe-digest';

@Injectable()
export class MailUnsubscribeService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService<AllConfigType>,
    private readonly prisma: PrismaService,
    private readonly i18n: I18nService,
  ) {}

  private get secret(): string {
    return this.configService.getOrThrow('auth.secret', { infer: true });
  }

  // No expiry: the link must keep working from old emails.
  async createUrl(userId: number): Promise<string> {
    const token = await this.jwtService.signAsync(
      { userId, purpose: UNSUBSCRIBE_PURPOSE },
      { secret: this.secret },
    );
    const backendDomain = this.configService.getOrThrow('app.backendDomain', {
      infer: true,
    });
    const apiPrefix = this.configService.getOrThrow('app.apiPrefix', {
      infer: true,
    });
    return `${backendDomain}/${apiPrefix}/v1/mail/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  async unsubscribe(
    token: string | undefined,
  ): Promise<{ ok: boolean; html: string }> {
    const userId = await this.verify(token);
    const user =
      userId === null
        ? null
        : await this.prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, languageCode: true },
          });

    if (!user) {
      return { ok: false, html: await this.renderPage('invalid', 'vi') };
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { emailDigestOptOut: true },
    });
    return {
      ok: true,
      html: await this.renderPage('success', user.languageCode),
    };
  }

  private async verify(token: string | undefined): Promise<number | null> {
    if (!token) return null;
    try {
      const payload = await this.jwtService.verifyAsync<{
        userId?: unknown;
        purpose?: unknown;
      }>(token, { secret: this.secret });
      return payload.purpose === UNSUBSCRIBE_PURPOSE &&
        Number.isInteger(payload.userId)
        ? (payload.userId as number)
        : null;
    } catch {
      return null;
    }
  }

  private async renderPage(
    kind: 'success' | 'invalid',
    lang: string,
  ): Promise<string> {
    const [title, body] = await Promise.all([
      this.i18n.t(`unsubscribe.${kind}.title`, { lang }),
      this.i18n.t(`unsubscribe.${kind}.body`, { lang }),
    ]);
    return `<!DOCTYPE html><html lang="${lang === 'en' ? 'en' : 'vi'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body style="font-family:sans-serif;max-width:480px;margin:64px auto;padding:0 16px;text-align:center;color:#0f1d35"><h1 style="font-size:22px">${title}</h1><p style="line-height:1.6">${body}</p></body></html>`;
  }
}
