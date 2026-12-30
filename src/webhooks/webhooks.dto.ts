import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, IsUUID, Length } from 'class-validator';
import { IsMinorUnits } from '../common/money';
import { Currency } from '../generated/prisma/enums';

export class DepositEventDto {
  @ApiProperty({ example: 'bank_ref_0001' })
  @IsString()
  @Length(1, 100)
  reference: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  walletId: string;

  @IsMinorUnits()
  amount: string;

  @ApiProperty({ enum: Currency })
  @IsEnum(Currency)
  currency: Currency;
}
