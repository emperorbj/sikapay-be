import { ApiProperty } from '@nestjs/swagger';
import { TransactionStatus } from '../../generated/prisma/client.js';

export class InitializedTransactionDto {
  @ApiProperty({
    description: 'Identifies the payment. Save it to verify the payment later',
    example: 'txn_0123456789abcdef01234567',
  })
  reference: string;

  @ApiProperty({
    description: 'Send the customer here to pay',
    example: 'http://localhost:5173/checkout/txn_0123456789abcdef01234567',
  })
  checkoutUrl: string;
}

export class TransactionDto {
  @ApiProperty({
    format: 'uuid',
    example: '01942f3e-7c1d-7e30-b4c5-5d6e7f8a9b0c',
  })
  id: string;

  @ApiProperty({ example: 'txn_0123456789abcdef01234567' })
  reference: string;

  @ApiProperty({
    description: 'Amount in kobo',
    type: 'integer',
    example: 50_000,
  })
  amount: number;

  @ApiProperty({
    description:
      'Fee in kobo, taken from what you receive: 1.5% + ₦100, up to ₦2,000. null until the payment succeeds',
    type: 'integer',
    nullable: true,
    example: 10_750,
  })
  fee: number | null;

  @ApiProperty({
    description: 'Total refunded so far, in kobo',
    type: 'integer',
    example: 0,
  })
  refundedAmount: number;

  @ApiProperty({ example: 'NGN' })
  currency: string;

  @ApiProperty({
    enum: TransactionStatus,
    enumName: 'TransactionStatus',
    example: 'PENDING',
  })
  status: TransactionStatus;

  @ApiProperty({ example: 'customer@example.com' })
  customerEmail: string;

  @ApiProperty({
    description: 'The details you sent, or null',
    type: 'object',
    additionalProperties: true,
    nullable: true,
    example: { orderId: 'ORDER-1001' },
  })
  metadata: unknown;

  @ApiProperty({ example: '2027-01-01T12:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2027-01-01T12:00:00.000Z' })
  updatedAt: Date;
}

export class StatusChangeDto {
  @ApiProperty({
    enum: TransactionStatus,
    enumName: 'TransactionStatus',
    example: 'PENDING',
  })
  from: TransactionStatus;

  @ApiProperty({
    enum: TransactionStatus,
    enumName: 'TransactionStatus',
    example: 'SUCCESS',
  })
  to: TransactionStatus;

  @ApiProperty({ example: '2027-01-01T12:05:00.000Z' })
  createdAt: Date;
}

export class TransactionDetailsDto extends TransactionDto {
  @ApiProperty({
    description: 'Every status change, oldest first. Empty while PENDING',
    type: [StatusChangeDto],
  })
  statusChanges: StatusChangeDto[];
}

export class TransactionPageDto {
  @ApiProperty({ type: [TransactionDto] })
  data: TransactionDto[];

  @ApiProperty({
    description: 'Send as cursor to get the next page. null on the last page',
    type: String,
    format: 'uuid',
    nullable: true,
    example: '01942f3e-7c1d-7e30-b4c5-5d6e7f8a9b0c',
  })
  nextCursor: string | null;
}
