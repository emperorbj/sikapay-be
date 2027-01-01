import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { TransactionStatus } from '../../generated/prisma/client.js';

const OUTCOMES = ['SUCCESS', 'FAILED', 'ABANDONED'] as const;

export class CompletePaymentDto {
  @ApiProperty({
    description: 'How the pretend payment should end',
    enum: OUTCOMES,
    example: 'SUCCESS',
  })
  @IsIn(OUTCOMES)
  outcome: (typeof OUTCOMES)[number];
}

export class CheckoutDto {
  @ApiProperty({ example: 'txn_0123456789abcdef01234567' })
  reference: string;

  @ApiProperty({
    description: 'The business being paid',
    example: 'Ada Stores',
  })
  businessName: string;

  @ApiProperty({
    description: 'Amount in kobo',
    type: 'integer',
    example: 50_000,
  })
  amount: number;

  @ApiProperty({ example: 'NGN' })
  currency: string;

  @ApiProperty({
    enum: TransactionStatus,
    enumName: 'TransactionStatus',
    example: 'PENDING',
  })
  status: TransactionStatus;
}
