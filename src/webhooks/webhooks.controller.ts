import { Body, Controller, Headers, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Public } from '../auth/auth.guard';
import { isValidSignature } from './signature';
import { DepositEventDto } from './webhooks.dto';
import { WebhooksService } from './webhooks.service';

@ApiTags('webhooks')
@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly webhooks: WebhooksService,
    private readonly config: ConfigService,
  ) {}

  /** No user token here. The caller proves who it is by signing the exact bytes it sent. */
  @Public()
  @Post('deposits')
  @HttpCode(200)
  @ApiHeader({ name: 'X-Signature', required: true, description: 'Hex HMAC-SHA256 of the raw request body' })
  deposit(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-signature') signature: string | undefined,
    @Body() event: DepositEventDto,
  ) {
    const secret = this.config.getOrThrow<string>('WEBHOOK_SECRET');
    if (!request.rawBody || !isValidSignature(request.rawBody, signature, secret)) {
      throw new UnauthorizedException('Invalid signature');
    }
    return this.webhooks.deposit(event);
  }
}
