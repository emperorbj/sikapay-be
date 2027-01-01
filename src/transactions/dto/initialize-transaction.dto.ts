import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsInt,
  IsObject,
  IsOptional,
  Max,
  Min,
} from 'class-validator';
import { normalizeEmail } from '../../auth/normalize-email.js';

const MIN_AMOUNT = 20_000; // ₦200
const MAX_AMOUNT = 1_000_000_000; // ₦10,000,000

export class InitializeTransactionDto {
  @ApiProperty({
    description:
      'Amount in kobo, as a whole number. 50000 is ₦500. From ₦200 to ₦10,000,000',
    type: 'integer',
    example: 50_000,
    minimum: MIN_AMOUNT,
    maximum: MAX_AMOUNT,
  })
  @IsInt()
  @Min(MIN_AMOUNT)
  @Max(MAX_AMOUNT)
  amount: number;

  @ApiProperty({
    description: 'Email of the customer who is paying. Saved in lowercase',
    example: 'customer@example.com',
    format: 'email',
    maxLength: 254,
  })
  @Transform(({ value }) => normalizeEmail(value))
  @IsEmail()
  customerEmail: string;

  @ApiPropertyOptional({
    description:
      'Your own details about the payment, returned unchanged. Do not put secrets or card details here',
    type: 'object',
    additionalProperties: true,
    example: { orderId: 'ORDER-1001' },
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
