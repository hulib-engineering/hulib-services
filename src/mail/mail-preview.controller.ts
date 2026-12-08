import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { MailService } from './mail.service';

@ApiTags('Mail preview')
@Controller('mail/preview')
export class MailPreviewController {
  constructor(private readonly mailService: MailService) { }

  @Get('upload-story-liber')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiProduces('text/html')
  @ApiOperation({ summary: 'Preview the monthly Liber email without sending it' })
  previewUploadStoryLiber(@Query('name') name?: string): Promise<string> {
    const fullName = typeof name === 'string' ? name.trim().slice(0, 80) : '';
    return this.mailService.previewUploadStoryReminderEmailLiber(fullName || 'Hoa');
  }

  // Mock-data preview, disabled for release; uncomment to preview locally.
  // @Get('weekly-story-digest')
  // @Header('Content-Type', 'text/html; charset=utf-8')
  // @Header('Cache-Control', 'no-store')
  // @ApiProduces('text/html')
  // @ApiOperation({ summary: 'Preview the weekly Huber story digest email' })
  // previewWeeklyStoryDigest(@Query('lang') lang?: string): Promise<string> {
  //   return this.mailService.previewWeeklyStoryDigest(
  //     lang === 'en' ? 'en' : 'vi',
  //   );
  // }

  // @Get('new-stories')
  // @Header('Content-Type', 'text/html; charset=utf-8')
  // @Header('Cache-Control', 'no-store')
  // @ApiProduces('text/html')
  // @ApiOperation({ summary: 'Preview the "5 new stories" email' })
  // previewNewStories(@Query('lang') lang?: string): Promise<string> {
  //   return this.mailService.previewNewStories(lang === 'en' ? 'en' : 'vi');
  // }
}
