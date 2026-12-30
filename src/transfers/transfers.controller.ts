import { BadRequestException, Body, Controller, Headers, Post, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { UserId } from '../auth/auth.guard';
import { CreateTransferDto } from './transfers.dto';
import { TransfersService } from './transfers.service';

@ApiTags('transfers')
@ApiBearerAuth()
@Controller('transfers')
export class TransfersController {
  constructor(private readonly transfers: TransfersService) {}

  @Post()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'A new random value for each transfer' })
  async create(
    @UserId() userId: string,
    @Headers('idempotency-key') key: string | undefined,
    @Body() body: CreateTransferDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    if (!key || key.length > 100) {
      throw new BadRequestException('Idempotency-Key header is required (100 characters at most)');
    }
    const { replayed, transfer } = await this.transfers.create(userId, key, body);
    if (replayed) response.status(200).setHeader('Idempotent-Replayed', 'true');
    return transfer;
  }
}
