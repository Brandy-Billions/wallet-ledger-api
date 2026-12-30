import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { UserId } from '../auth/auth.guard';
import { CreateWalletDto, ListEntriesDto } from './wallets.dto';
import { WalletsService } from './wallets.service';

@ApiTags('wallets')
@ApiBearerAuth()
@Controller('wallets')
export class WalletsController {
  constructor(private readonly wallets: WalletsService) {}

  @Post()
  create(@UserId() userId: string, @Body() body: CreateWalletDto) {
    return this.wallets.create(userId, body.currency);
  }

  @Get()
  list(@UserId() userId: string) {
    return this.wallets.list(userId);
  }

  @Get(':id')
  get(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.wallets.get(userId, id);
  }

  @Get(':id/entries')
  entries(@UserId() userId: string, @Param('id', ParseUUIDPipe) id: string, @Query() query: ListEntriesDto) {
    return this.wallets.entries(userId, id, query);
  }
}
