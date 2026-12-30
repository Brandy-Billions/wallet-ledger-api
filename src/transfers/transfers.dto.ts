import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { IsMinorUnits } from '../common/money';

export class CreateTransferDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  fromWalletId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  toWalletId: string;

  @IsMinorUnits()
  amount: string;

  @ApiPropertyOptional({ example: 'Lunch', maxLength: 140 })
  @IsOptional()
  @IsString()
  @MaxLength(140)
  description?: string;
}
