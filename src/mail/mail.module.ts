import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BullModule } from '@nestjs/bull';
import { JwtModule } from '@nestjs/jwt';
import { MailService } from '@mail/mail.service';
import { MailerModule } from '@mailer/mailer.module';
import { MailSchedulerService } from '@mail/mail-scheduler.service';
import { MailProcessor } from '@mail/mail.processor';
import { MailPreviewController } from './mail-preview.controller';
import { MailUnsubscribeController } from './mail-unsubscribe.controller';
import { MailUnsubscribeService } from './mail-unsubscribe.service';

@Module({
  imports: [
    ConfigModule,
    MailerModule,
    BullModule.registerQueue({ name: 'mail' }),
    JwtModule.register({}),
  ],
  providers: [
    MailService,
    MailSchedulerService,
    MailProcessor,
    MailUnsubscribeService,
  ],
  controllers: [MailPreviewController, MailUnsubscribeController],
  exports: [
    MailService,
    MailSchedulerService,
    MailUnsubscribeService,
    BullModule,
  ],
})
export class MailModule {}
