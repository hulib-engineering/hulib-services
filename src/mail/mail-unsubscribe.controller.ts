import {
  Controller,
  Get,
  Header,
  HttpStatus,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { MailUnsubscribeService } from './mail-unsubscribe.service';

@ApiTags('Mail')
@Controller({ path: 'mail/unsubscribe', version: '1' })
export class MailUnsubscribeController {
  constructor(private readonly unsubscribeService: MailUnsubscribeService) {}

  @Get()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @ApiProduces('text/html')
  @ApiOperation({ summary: 'Unsubscribe from digest emails via email link' })
  unsubscribe(
    @Query('token') token: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    return this.handle(token, res);
  }

  // RFC 8058 one-click: mail clients POST to the List-Unsubscribe URL.
  @Post()
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiOperation({ summary: 'One-click unsubscribe (List-Unsubscribe-Post)' })
  oneClickUnsubscribe(
    @Query('token') token: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    return this.handle(token, res);
  }

  private async handle(
    token: string | undefined,
    res: Response,
  ): Promise<string> {
    const { ok, html } = await this.unsubscribeService.unsubscribe(token);
    res.status(ok ? HttpStatus.OK : HttpStatus.BAD_REQUEST);
    return html;
  }
}
