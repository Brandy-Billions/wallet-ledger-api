import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Matches } from 'class-validator';

/**
 * Amounts travel as strings of whole minor units ("250000" = NGN 2,500.00).
 * JSON numbers lose precision above 2^53, and decimals cause rounding errors.
 */
export const IsMinorUnits = () =>
  applyDecorators(
    ApiProperty({ example: '250000', description: 'Whole minor units (kobo or cents), as a string' }),
    Matches(/^[1-9]\d{0,14}$/, {
      message: '$property must be a positive whole number of minor units, sent as a string',
    }),
  );
