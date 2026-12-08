import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { I18nContext, I18nService } from 'nestjs-i18n';
import {
  MailData,
  WeeklyStoryDigestMail,
  NewStoriesMail,
} from './interfaces/mail-data.interface';

import { MaybeType } from '@utils/types/maybe.type';
import { MailerService } from '@mailer/mailer.service';
import path from 'path';
import { AllConfigType } from '@config/config.type';
import { User } from '@users/domain/user';

@Injectable()
export class MailService {
  constructor(
    private readonly mailerService: MailerService,
    private readonly configService: ConfigService<AllConfigType>,
    private readonly i18n: I18nService, // inject this instead of relying on context
  ) { }

  async userSignUp(
    mailData: MailData<{ code: number; name: string }>,
  ): Promise<void> {
    const i18n = I18nContext.current();
    let emailConfirmTitle: MaybeType<string>;
    let dear: MaybeType<string>;
    let thank: MaybeType<string>;
    let guide: MaybeType<string>;
    let contact: MaybeType<string>;
    let welcome: MaybeType<string>;

    let regard: MaybeType<string>;

    if (i18n) {
      [emailConfirmTitle, dear, thank, guide, contact, welcome, regard] =
        await Promise.all([
          i18n.t('common.confirmEmail'),
          i18n.t('common.dear'),
          i18n.t('confirm-email.thank'),
          i18n.t('confirm-email.guide'),
          i18n.t('confirm-email.contact'),
          i18n.t('confirm-email.welcome'),
          i18n.t('common.bestRegards'),
        ]);
    }

    const url = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: emailConfirmTitle,
      text: `${mailData.data.code.toString()} ${emailConfirmTitle}`,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', {
          infer: true,
        }),
        'src',
        'mail',
        'mail-templates',
        'activation.hbs',
      ),
      context: {
        title: emailConfirmTitle,
        fullname: mailData.data.name.toString(),
        url: url.toString(),
        code: mailData.data.code.toString().split('').join(' '),
        dear,
        thank,
        guide,
        contact,
        welcome,
        regard,
      },
    });
  }

  async forgotPassword(
    mailData: MailData<{
      name: User['fullName'];
      hash: string;
      tokenExpires: number;
      tokenExpiresIn: string;
    }>,
  ): Promise<void> {
    const i18n = I18nContext.current();
    let dear: MaybeType<string>;
    let resetPasswordTitle: MaybeType<string>;
    let guide: MaybeType<string>;
    let warningPt1: MaybeType<string>;
    let warningPt2: MaybeType<string>;
    let contact: MaybeType<string>;
    let regard: MaybeType<string>;

    if (i18n) {
      [
        resetPasswordTitle,
        dear,
        guide,
        warningPt1,
        warningPt2,
        contact,
        regard,
      ] = await Promise.all([
        i18n.t('common.resetPassword'),
        i18n.t('common.dear'),
        i18n.t('reset-password.guide'),
        i18n.t('reset-password.warningPt1'),
        i18n.t('reset-password.warningPt2'),
        i18n.t('reset-password.contact'),
        i18n.t('common.bestRegards'),
      ]);
    }

    const url = new URL(
      this.configService.getOrThrow('app.frontendDomain', {
        infer: true,
      }) + '/auth/reset-password',
    );
    url.searchParams.set('hash', mailData.data.hash);
    url.searchParams.set('expires', mailData.data.tokenExpires.toString());

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: resetPasswordTitle,
      text: `${url.toString()} ${resetPasswordTitle}`,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', {
          infer: true,
        }),
        'src',
        'mail',
        'mail-templates',
        'reset-password.hbs',
      ),
      context: {
        title: resetPasswordTitle,
        fullname: mailData.data.name,
        url: url.toString(),
        expirationPeriod: mailData.data.tokenExpiresIn,
        dear,
        guide,
        warningPt1,
        warningPt2,
        contact,
        regard,
      },
    });
  }

  async confirmNewEmail(mailData: MailData<{ code: string }>): Promise<void> {
    const i18n = I18nContext.current();
    let emailConfirmTitle: MaybeType<string>;
    let guide: MaybeType<string>;
    let contact: MaybeType<string>;
    let welcome: MaybeType<string>;
    let regard: MaybeType<string>;

    if (i18n) {
      [emailConfirmTitle, guide, contact, welcome, regard] = await Promise.all([
        i18n.t('confirm-new-email.title'),
        i18n.t('confirm-new-email.guide'),
        i18n.t('confirm-email.contact'),
        i18n.t('confirm-email.welcome'),
        i18n.t('common.bestRegards'),
      ]);
    }

    const url = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: emailConfirmTitle,
      text: `${mailData.data.code.toString()} ${emailConfirmTitle}`,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', {
          infer: true,
        }),
        'src',
        'mail',
        'mail-templates',
        'confirm-new-email.hbs',
      ),
      context: {
        title: emailConfirmTitle,
        url: url.toString(),
        code: mailData.data.code.toString().split('').join(' '),
        guide,
        contact,
        welcome,
        regard,
      },
    });
  }

  async remindParticipants(
    mailData: MailData<{
      name: string;
      sessionUrl: string;
      isHuber: boolean;
      locale?: string;
    }>,
  ): Promise<void> {
    const locale = mailData.data.locale === 'en' ? 'en' : 'vi';

    const [
      reminderLiberEmailTitle,
      reminderHubberEmailTitle,
      dear,
      reminderLiberPt1,
      reminderHuberPt1,
      reminderPt2,
      reminderPt3,
      reminderPt4,
      regard,
    ] = await Promise.all([
      this.i18n.t('common.reminderLiberEmail', { lang: locale }),
      this.i18n.t('common.reminderHubberEmail', { lang: locale }),
      this.i18n.t('common.dear', { lang: locale }),
      this.i18n.t('reminder-email.reminderLiberPt1', { lang: locale }),
      this.i18n.t('reminder-email.reminderHuberPt1', { lang: locale }),
      this.i18n.t('reminder-email.reminderPt2', { lang: locale }),
      this.i18n.t('reminder-email.reminderPt3', { lang: locale }),
      this.i18n.t('reminder-email.reminderPt4', { lang: locale }),
      this.i18n.t('common.bestRegards', { lang: locale }),
    ]);

    const url = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    if (mailData.data.isHuber) {
      await this.mailerService.sendMail({
        to: mailData.to,
        subject: reminderHubberEmailTitle,
        text: reminderHubberEmailTitle,
        templatePath: path.join(
          this.configService.getOrThrow('app.workingDirectory', {
            infer: true,
          }),
          'src',
          'mail',
          'mail-templates',
          'reminder.hbs',
        ),
        context: {
          locale,
          title: reminderHubberEmailTitle,
          fullname: mailData.data.name.toString(),
          url,
          sessionUrl: mailData.data.sessionUrl.toString(),
          dear,
          reminderPt1: reminderHuberPt1,
          reminderPt2,
          reminderPt3,
          reminderPt4,
          regard,
          footerDescription: this.i18n.t('meeting-email.footerDescription', {
            lang: locale,
          }),
        },
      });
    } else {
      await this.mailerService.sendMail({
        to: mailData.to,
        subject: reminderLiberEmailTitle,
        text: reminderLiberEmailTitle,
        templatePath: path.join(
          this.configService.getOrThrow('app.workingDirectory', {
            infer: true,
          }),
          'src',
          'mail',
          'mail-templates',
          'reminder.hbs',
        ),
        context: {
          locale,
          title: reminderLiberEmailTitle,
          fullname: mailData.data.name.toString(),
          url,
          sessionUrl: mailData.data.sessionUrl.toString(),
          dear,
          reminderPt1: reminderLiberPt1,
          reminderPt2,
          reminderPt3,
          reminderPt4,
          regard,
          footerDescription: this.i18n.t('meeting-email.footerDescription', {
            lang: locale,
          }),
        },
      });
    }
  }

  async sendBookingEmail(
    mailData: MailData<{
      huberName: string;
      liberName: string;
      sessionTime: string;
      sessionDate: string;
      storyTitle: string;
      message: string;
      sessionId?: number;
      locale?: string;
    }>,
  ): Promise<void> {
    const locale = mailData.data.locale === 'en' ? 'en' : 'vi';

    const [
      bookingEmailTitle,
      dear,
      bookingPt1,
      bookingPt2,
      bookingPt3,
      bookingPt4,
      bookingPt5,
      bookingPt6,
      bookingPt7,
      bookingPt8,
      contact,
      regard,
    ] = await Promise.all([
      this.i18n.t('common.bookingEmail', { lang: locale }),
      this.i18n.t('common.dear', { lang: locale }),
      this.i18n.t('booking-email.bookingPt1', { lang: locale }),
      this.i18n.t('booking-email.bookingPt2', { lang: locale }),
      this.i18n.t('booking-email.bookingPt3', { lang: locale }),
      this.i18n.t('booking-email.bookingPt4', { lang: locale }),
      this.i18n.t('booking-email.bookingPt5', { lang: locale }),
      this.i18n.t('booking-email.bookingPt6', { lang: locale }),
      this.i18n.t('booking-email.bookingPt7', { lang: locale }),
      this.i18n.t('booking-email.bookingPt8', { lang: locale }),
      this.i18n.t('reset-password.contact', { lang: locale }),
      this.i18n.t('common.bestRegards', { lang: locale }),
    ]);

    const url = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    const schedulingUrl = new URL(
      mailData.data.sessionId
        ? `/my-schedule/${mailData.data.sessionId}`
        : '/my-schedule',
      url,
    ).toString();

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: bookingEmailTitle,
      text: bookingEmailTitle,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', {
          infer: true,
        }),
        'src',
        'mail',
        'mail-templates',
        'booking.hbs',
      ),
      context: {
        locale,
        title: bookingEmailTitle,
        huberName: mailData.data.huberName,
        liberName: mailData.data.liberName,
        sessionTime: mailData.data.sessionTime,
        sessionDate: mailData.data.sessionDate,
        storyTitle: mailData.data.storyTitle,
        message: mailData.data.message,
        dear,
        bookingPt1,
        bookingPt2,
        bookingPt3,
        bookingPt4,
        bookingPt5,
        bookingPt6,
        bookingPt7,
        bookingPt8,
        contact,
        url,
        schedulingUrl,
        regard,
        footerDescription: this.i18n.t('meeting-email.footerDescription', {
          lang: locale,
        }),
      },
    });
  }

  async sendUploadStoryReminderEmailLiber(mailData: {
    to: string;
    data: {
      fullName: string;
      locale?: string;
    };
  }): Promise<void> {
    const message = await this.buildUploadStoryReminderEmailLiber(
      mailData.data.fullName,
      mailData.data.locale,
    );
    await this.mailerService.sendMail({ to: mailData.to, ...message });
  }

  async previewUploadStoryReminderEmailLiber(
    fullName = 'Hoa',
  ): Promise<string> {
    const { templatePath, context } =
      await this.buildUploadStoryReminderEmailLiber(fullName);
    return this.mailerService.renderTemplate(templatePath, context);
  }

  private async buildUploadStoryReminderEmailLiber(
    fullName: string,
    locale = 'vi',
  ) {
    const [title, dear, p1, p3, p4, p5, p6, buttonLabel] = await Promise.all([
      this.i18n.t('upload-story-liber.title', { lang: locale }),
      this.i18n.t('common.dear', { lang: locale }),
      this.i18n.t('upload-story-liber.p1', { lang: locale }),
      this.i18n.t('upload-story-liber.p3', { lang: locale }),
      this.i18n.t('upload-story-liber.p4', { lang: locale }),
      this.i18n.t('upload-story-liber.p5', { lang: locale }),
      this.i18n.t('upload-story-liber.p6', { lang: locale }),
      this.i18n.t('upload-story-liber.buttonLabel', { lang: locale }),
    ]);

    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });
    const facebookUrl = 'https://www.facebook.com/hulibvietnam';
    const instagramUrl =
      'https://www.instagram.com/hulibofficial?utm_source=ig_web_button_share_sheet&igsh=ZDNlZDc0MzIxNw==';
    const tiktokUrl =
      'https://www.tiktok.com/@hulibvn?is_from_webapp=1&sender_device=pc';

    return {
      subject: title,
      text: `${dear} ${fullName},\n\n${p1}\n\n${p3}\n${p4}\n\n${buttonLabel}: ${webAppLink}\n\n${p5} ${p6}\nThe HuLib Team`,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'upload-story-liber.hbs',
      ),
      context: {
        dear,
        liberFullName: fullName,
        title,
        p1,
        p3,
        p4,
        p5,
        p6,
        buttonLabel,
        webAppLink,
        facebookUrl,
        instagramUrl,
        tiktokUrl,
      },
    };
  }

  async sendUploadStoryReminderEmailHuber(mailData: {
    to: string;
    data: {
      fullName: string;
      locale?: string;
    };
  }): Promise<void> {
    const locale = mailData.data.locale || 'vi';

    const [title, subTitle, dear, p1, p2, p3, p4, p5, p6] = await Promise.all([
      this.i18n.t('upload-story-huber.title', { lang: locale }),
      this.i18n.t('upload-story-huber.subTitle', { lang: locale }),
      this.i18n.t('common.dear', { lang: locale }),
      this.i18n.t('upload-story-huber.p1', { lang: locale }),
      this.i18n.t('upload-story-huber.p2', { lang: locale }),
      this.i18n.t('upload-story-huber.p3', { lang: locale }),
      this.i18n.t('upload-story-huber.p4', { lang: locale }),
      this.i18n.t('upload-story-huber.p5', { lang: locale }),
      this.i18n.t('upload-story-huber.p6', { lang: locale }),
    ]);

    const frontendDomain = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });
    const webAppLink = frontendDomain;
    const facebookUrl = 'https://www.facebook.com/hulibvietnam';
    const instagramUrl =
      'https://www.instagram.com/hulibofficial?utm_source=ig_web_button_share_sheet&igsh=ZDNlZDc0MzIxNw==';
    const tiktokUrl =
      'https://www.tiktok.com/@hulibvn?is_from_webapp=1&sender_device=pc';

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: title,
      text: `${dear} ${mailData.data.fullName}, ${p1}`,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'upload-story-huber.hbs',
      ),
      context: {
        dear,
        huberFullName: mailData.data.fullName,
        title,
        subTitle,
        p1,
        p2,
        p3,
        p4,
        p5,
        p6,
        webAppLink,
        facebookUrl,
        instagramUrl,
        tiktokUrl,
      },
    });
  }

  async userBanned(mailData: {
    to: string;
    data: {
      fullName: string;
      locale?: string;
    };
  }): Promise<void> {
    const locale = mailData.data.locale || 'vi';

    const [title, subTitle, dear, p1, p2, p3, p4, p5] = await Promise.all([
      this.i18n.t('user-banned.title', { lang: locale }),
      this.i18n.t('user-banned.subTitle', { lang: locale }),
      this.i18n.t('common.dear', { lang: locale }),
      this.i18n.t('user-banned.p1', { lang: locale }),
      this.i18n.t('user-banned.p2', { lang: locale }),
      this.i18n.t('user-banned.p3', { lang: locale }),
      this.i18n.t('user-banned.p4', { lang: locale }),
      this.i18n.t('user-banned.p5', { lang: locale }),
    ]);

    const frontendDomain = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });
    const webAppLink = frontendDomain;
    const facebookUrl = 'https://www.facebook.com/hulibvietnam';
    const instagramUrl =
      'https://www.instagram.com/hulibofficial?utm_source=ig_web_button_share_sheet&igsh=ZDNlZDc0MzIxNw==';
    const tiktokUrl =
      'https://www.tiktok.com/@hulibvn?is_from_webapp=1&sender_device=pc';

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: title,
      text: `${dear} ${mailData.data.fullName}, ${p1}`,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'ban.hbs',
      ),
      context: {
        dear,
        huberFullName: mailData.data.fullName,
        title,
        subTitle,
        p1,
        p2,
        p3,
        p4,
        p5,
        webAppLink,
        facebookUrl,
        instagramUrl,
        tiktokUrl,
      },
    });
  }

  async storySubmittedAdmin(data: {
    storyId: number;
    storyTitle: string;
  }): Promise<void> {
    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });
    const to = this.configService.getOrThrow('mail.storyAdminEmail', {
      infer: true,
    });
    await this.mailerService.sendMail({
      to,
      subject: 'Câu chuyện mới được gửi',
      text: `Xin chào HuLib Admin,\n\nMột câu chuyện mới đã được gửi và đang chờ xét duyệt.\nTên câu chuyện: ${data.storyTitle}\n${webAppLink}/admin/awaiting-stories`,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'story-status.hbs',
      ),
      context: {
        title: 'Câu chuyện mới được gửi',
        dear: 'Xin chào',
        fullName: 'HuLib Admin',
        p1: 'Một câu chuyện mới đã được gửi và đang chờ xét duyệt.',
        storyTitleLabel: 'Tên câu chuyện:',
        storyTitle: data.storyTitle,
        buttonLabel: 'Xem câu chuyện chờ duyệt',
        buttonUrl: `${webAppLink.replace(/\/$/, '')}/admin/awaiting-stories`,
        webAppLink,
      },
    });
  }

  async storySubmitted(mailData: {
    to: string;
    data: {
      fullName: string;
      storyTitle: string;
      storyId: number;
      locale?: string;
    };
  }): Promise<void> {
    const locale = mailData.data.locale || 'vi';

    const [title, subTitle, storyTitleLabel, dear, p1, p2, buttonLabel] =
      await Promise.all([
        this.i18n.t('story-submitted.title', { lang: locale }),
        this.i18n.t('story-submitted.subTitle', { lang: locale }),
        this.i18n.t('story-submitted.storyTitleLabel', { lang: locale }),
        this.i18n.t('common.dear', { lang: locale }),
        this.i18n.t('story-submitted.p1', { lang: locale }),
        this.i18n.t('story-submitted.p2', { lang: locale }),
        this.i18n.t('story-submitted.buttonLabel', { lang: locale }),
      ]);

    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: title,
      text: `${dear} ${mailData.data.fullName}, ${p1}`,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'story-status.hbs',
      ),
      context: {
        dear,
        fullName: mailData.data.fullName,
        title,
        subTitle,
        storyTitleLabel,
        storyTitle: mailData.data.storyTitle,
        p1,
        p2,
        buttonLabel,
        buttonUrl: `${webAppLink}/stories/${mailData.data.storyId}`,
        webAppLink,
      },
    });
  }

  async storyRejected(mailData: {
    to: string;
    data: {
      fullName: string;
      storyTitle: string;
      storyId: number;
      rejectReason?: string;
      locale?: string;
    };
  }): Promise<void> {
    const locale = mailData.data.locale || 'vi';

    const [title, subTitle, dear, p1Template, p2, buttonLabel] =
      await Promise.all([
        this.i18n.t('story-rejected.title', { lang: locale }),
        this.i18n.t('story-rejected.subTitle', { lang: locale }),
        this.i18n.t('common.dear', { lang: locale }),
        this.i18n.t('story-rejected.p1', { lang: locale }),
        this.i18n.t('story-rejected.p2', { lang: locale }),
        this.i18n.t('story-rejected.buttonLabel', { lang: locale }),
      ]);

    const p1 = (p1Template as string).replace(
      '{storyTitle}',
      mailData.data.storyTitle,
    );

    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: title,
      text: `${dear} ${mailData.data.fullName}, ${p1}`,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'story-status.hbs',
      ),
      context: {
        dear,
        fullName: mailData.data.fullName,
        title,
        subTitle,
        rejectReason: mailData.data.rejectReason,
        p1,
        p2,
        buttonLabel,
        buttonUrl: `${webAppLink}/stories/${mailData.data.storyId}`,
        webAppLink,
      },
    });
  }

  async storyApproved(mailData: {
    to: string;
    data: {
      fullName: string;
      storyTitle: string;
      storyId: number;
      locale?: string;
    };
  }): Promise<void> {
    const locale = mailData.data.locale || 'vi';

    const [title, subTitle, dear, p1Template, p2, buttonLabel] =
      await Promise.all([
        this.i18n.t('story-approved.title', { lang: locale }),
        this.i18n.t('story-approved.subTitle', { lang: locale }),
        this.i18n.t('common.dear', { lang: locale }),
        this.i18n.t('story-approved.p1', { lang: locale }),
        this.i18n.t('story-approved.p2', { lang: locale }),
        this.i18n.t('story-approved.buttonLabel', { lang: locale }),
      ]);

    const p1 = (p1Template as string).replace(
      '{storyTitle}',
      mailData.data.storyTitle,
    );

    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: title,
      text: `${dear} ${mailData.data.fullName}, ${p1}`,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'story-status.hbs',
      ),
      context: {
        dear,
        fullName: mailData.data.fullName,
        title,
        subTitle,
        p1,
        p2,
        buttonLabel,
        buttonUrl: `${webAppLink}/stories/${mailData.data.storyId}`,
        webAppLink,
      },
    });
  }

  async welcomeHuber(mailData: {
    to: string;
    data: {
      fullName: string;
      locale?: string;
    };
  }): Promise<void> {
    const locale = mailData.data.locale || 'vi';

    const [title, subTitle, dear, p1, p2, p3, buttonLabel] = await Promise.all([
      this.i18n.t('welcome-huber.title', { lang: locale }),
      this.i18n.t('welcome-huber.subTitle', { lang: locale }),
      this.i18n.t('common.dear', { lang: locale }),
      this.i18n.t('welcome-huber.p1', { lang: locale }),
      this.i18n.t('welcome-huber.p2', { lang: locale }),
      this.i18n.t('welcome-huber.p3', { lang: locale }),
      this.i18n.t('welcome-huber.buttonLabel', { lang: locale }),
    ]);

    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: title,
      text: `${dear} ${mailData.data.fullName}, ${p1}`,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'welcome-huber.hbs',
      ),
      context: {
        dear,
        fullName: mailData.data.fullName,
        title,
        subTitle,
        p1,
        p2,
        p3,
        buttonLabel,
        buttonUrl: `${webAppLink}/profile`,
        webAppLink,
      },
    });
  }

  async meetingConfirmed(mailData: {
    to: string;
    data: {
      sessionId: number;
      recipientName: string;
      huberName: string;
      meetingDate: string;
      meetingTime: string;
      locale?: string;
    };
  }): Promise<void> {
    const webAppLink = this.configService
      .getOrThrow('app.frontendDomain', { infer: true })
      .replace(/\/$/, '');
    const { data } = mailData;
    const locale = data.locale === 'en' ? 'en' : 'vi';
    const text = (key: string) =>
      String(this.i18n.t(`meeting-email.${key}`, { lang: locale }));
    const title = text('confirmed.title');
    await this.mailerService.sendMail({
      to: mailData.to,
      subject: title,
      text: `${text('confirmed.greeting')} ${data.recipientName}, ${data.huberName} ${text('confirmed.message')} ${text('confirmed.time')}: ${data.meetingDate}, ${data.meetingTime}. ${webAppLink}/my-schedule/${data.sessionId}`,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'meeting-confirmed.hbs',
      ),
      context: {
        ...data,
        locale,
        title,
        greeting: text('confirmed.greeting'),
        confirmationMessage: text('confirmed.message'),
        detailsLabel: text('confirmed.details'),
        timeLabel: text('confirmed.time'),
        partnerLabel: text('confirmed.partner'),
        reminder: text('confirmed.reminder'),
        linkLabel: text('confirmed.link'),
        signoff: text('confirmed.signoff'),
        footerDescription: text('footerDescription'),
        webAppLink,
        meetingUrl: `${webAppLink}/my-schedule/${data.sessionId}`,
      },
    });
  }

  async meetingStatus(mailData: {
    to: string;
    data: {
      type: 'sent' | 'declined' | 'autoCanceled' | 'canceled';
      recipientName: string;
      huberName?: string;
      liberName?: string;
      meetingDate?: string;
      meetingTime?: string;
      reason?: string;
      locale?: string;
    };
  }): Promise<void> {
    const { data } = mailData;
    const locale = data.locale || 'vi';
    const baseKey = `meeting-status.${data.type}`;
    const [
      title,
      messageTemplate,
      closing,
      greeting,
      signoff,
      meetingLabel,
      reasonLabel,
      findHuber,
    ] = await Promise.all([
      this.i18n.t(`${baseKey}.title`, { lang: locale }),
      this.i18n.t(`${baseKey}.message`, { lang: locale }),
      this.i18n.t(`${baseKey}.closing`, { lang: locale }),
      this.i18n.t('meeting-status.greeting', { lang: locale }),
      this.i18n.t('meeting-status.signoff', { lang: locale }),
      this.i18n.t('meeting-status.meetingLabel', { lang: locale }),
      this.i18n.t('meeting-status.reasonLabel', { lang: locale }),
      this.i18n.t('meeting-status.findHuber', { lang: locale }),
    ]);
    const message = String(messageTemplate)
      .replace('{huberName}', data.huberName || '')
      .replace('{liberName}', data.liberName || '');
    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });

    await this.mailerService.sendMail({
      to: mailData.to,
      subject: String(title),
      text: `${String(greeting)} ${data.recipientName}, ${message}`,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'meeting-status.hbs',
      ),
      context: {
        locale,
        title,
        greeting,
        signoff,
        recipientName: data.recipientName,
        message,
        closing,
        meetingDate: data.meetingDate,
        meetingTime: data.meetingTime,
        meetingLabel,
        reason: data.reason,
        reasonLabel,
        actionLabel:
          data.type === 'declined' || data.type === 'autoCanceled'
            ? findHuber
            : undefined,
        actionUrl: webAppLink,
        webAppLink,
      },
    });
  }

  async weeklyStoryDigest(mailData: WeeklyStoryDigestMail): Promise<void> {
    const { subject, text, templatePath, context } = await this.buildWeeklyStoryDigest(mailData);

    await this.mailerService.sendMail({
      to: mailData.to,
      subject,
      text,
      throwOnError: true,
      list: { unsubscribe: mailData.unsubscribeUrl },
      headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      templatePath,
      context,
    });
  }

  // Mock-data preview, disabled for release; uncomment to preview locally.
  // async previewWeeklyStoryDigest(locale = 'vi'): Promise<string> {
  //   const { templatePath, context } = await this.buildWeeklyStoryDigest({
  //     to: '',
  //     unsubscribeUrl: '#',
  //     fullName: 'Hoa',
  //     locale,
  //     stories: [
  //       {
  //         id: 1,
  //         title: 'Hành trình vượt qua nỗi sợ',
  //         likes: 12,
  //         comments: 3,
  //         shares: 2,
  //       },
  //       {
  //         id: 2,
  //         title: 'Năm đầu đại học',
  //         likes: 4,
  //         comments: 0,
  //         shares: 1,
  //       },
  //     ],
  //   });
  //   return this.mailerService.renderTemplate(templatePath, context);
  // }

  private async buildWeeklyStoryDigest(mailData: WeeklyStoryDigestMail) {
    const lang = mailData.locale === 'en' ? 'en' : 'vi';
    const keys = [
      'title',
      'dear',
      'p1',
      'p2',
      'activityHeading',
      'likes',
      'comments',
      'shares',
      'buttonLabel',
      'p3',
      'p4',
      'p5',
      'signoff',
      'team',
      'unsubscribe',
    ] as const;
    const values = await Promise.all(
      keys.map((key) => this.i18n.t(`weekly-story-digest.${key}`, { lang })),
    );
    const t = Object.fromEntries(
      keys.map((key, i) => [key, values[i] as string]),
    ) as Record<(typeof keys)[number], string>;

    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });
    const stories = mailData.stories.map((story) => ({
      ...story,
      url: `${webAppLink}/explore-story/${story.id}`,
    }));
    const storyLines = stories
      .map(
        (s) =>
          `"${s.title}": ${t.likes} ${s.likes}, ${t.comments} ${s.comments}, ${t.shares} ${s.shares} - ${s.url}`,
      )
      .join('\n');

    return {
      subject: t.title,
      text: `${t.dear} ${mailData.fullName},\n\n${t.p1}\n${t.p2}\n\n${t.activityHeading}\n${storyLines}\n\n${t.p3}\n\n${t.signoff}\n${t.team}\n\n${t.unsubscribe}: ${mailData.unsubscribeUrl}`,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'weekly-story-digest.hbs',
      ),
      context: {
        ...t,
        lang,
        fullName: mailData.fullName,
        labels: {
          likes: t.likes,
          comments: t.comments,
          shares: t.shares,
        },
        stories,
        webAppLink,
        unsubscribeUrl: mailData.unsubscribeUrl,
      },
    };
  }

  async newStories(mailData: NewStoriesMail): Promise<void> {
    const { subject, text, templatePath, context } = await this.buildNewStories(mailData);
    await this.mailerService.sendMail({
      to: mailData.to,
      subject,
      text,
      throwOnError: true,
      list: { unsubscribe: mailData.unsubscribeUrl },
      headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      templatePath,
      context,
    });
  }

  // Mock-data preview, disabled for release; uncomment to preview locally.
  // async previewNewStories(locale = 'vi'): Promise<string> {
  //   const { templatePath, context } = await this.buildNewStories({
  //     to: '',
  //     unsubscribeUrl: '#',
  //     fullName: 'Hoa',
  //     locale,
  //     stories: [
  //       'Hành trình vượt qua nỗi sợ',
  //       'Năm đầu đại học',
  //       'Lần đầu đi làm thêm',
  //       'Người thầy đầu tiên',
  //       'Chuyến đi một mình',
  //     ].map((title, i) => ({ id: i + 1, title })),
  //   });
  //   return this.mailerService.renderTemplate(templatePath, context);
  // }

  private async buildNewStories(mailData: NewStoriesMail) {
    const lang = mailData.locale === 'en' ? 'en' : 'vi';
    const args = { count: mailData.stories.length };
    const keys = [
      'title',
      'dear',
      'p1',
      'p2',
      'heading',
      'p3',
      'p4',
      'buttonLabel',
      'p5',
      'signoff',
      'team',
      'unsubscribe',
    ] as const;
    const values = await Promise.all(
      keys.map((key) => this.i18n.t(`new-stories.${key}`, { lang, args })),
    );
    const t = Object.fromEntries(
      keys.map((key, i) => [key, values[i] as string]),
    ) as Record<(typeof keys)[number], string>;

    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });
    const exploreUrl = `${webAppLink}/explore-story`;
    const stories = mailData.stories.map((story) => ({
      ...story,
      url: `${webAppLink}/explore-story/${story.id}`,
    }));
    const storyLines = stories
      .map((s) => `- "${s.title}": ${s.url}`)
      .join('\n');

    return {
      subject: t.title,
      text: `${t.dear} ${mailData.fullName},\n\n${t.p1}\n${t.p2}\n\n${t.heading}\n${storyLines}\n\n${t.p3}\n${t.p4}\n\n${t.buttonLabel}: ${exploreUrl}\n\n${t.p5}\n\n${t.signoff}\n${t.team}\n\n${t.unsubscribe}: ${mailData.unsubscribeUrl}`,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'new-stories.hbs',
      ),
      context: {
        ...t,
        lang,
        fullName: mailData.fullName,
        stories,
        exploreUrl,
        webAppLink,
        unsubscribeUrl: mailData.unsubscribeUrl,
      },
    };
  }

  async sendNotification(mailData: {
    to: string;
    title: string;
    name: string;
    body: string;
    actionLabel?: string;
    actionUrl?: string;
  }): Promise<void> {
    const webAppLink = this.configService.getOrThrow('app.frontendDomain', {
      infer: true,
    });
    await this.mailerService.sendMail({
      to: mailData.to,
      subject: mailData.title,
      text: `${mailData.title}\n\n${mailData.body.replace(/<[^>]+>/g, '')}`,
      throwOnError: true,
      templatePath: path.join(
        this.configService.getOrThrow('app.workingDirectory', { infer: true }),
        'src',
        'mail',
        'mail-templates',
        'notification.hbs',
      ),
      context: {
        ...mailData,
        greeting: 'Hi',
        signoff: 'Best,',
        actionUrl: mailData.actionUrl || webAppLink,
      },
    });
  }
}
