import { ApiProperty } from '@nestjs/swagger';
import { ReconciliationResult } from '../../generated/prisma/client.js';

export class ReconciliationProblemDto {
  @ApiProperty({
    description: 'The payment with the problem',
    example: 'txn_0123456789abcdef01234567',
  })
  reference: string;

  @ApiProperty({
    description:
      'UNMATCHED: a payment or refund is missing from at least one source. AMOUNT_MISMATCH: every source has it, but the amounts differ',
    enum: [
      ReconciliationResult.UNMATCHED,
      ReconciliationResult.AMOUNT_MISMATCH,
    ],
    example: 'AMOUNT_MISMATCH',
  })
  result: ReconciliationResult;

  @ApiProperty({
    description: 'Paid in kobo, from our transactions. 0 means no record',
    type: 'integer',
    example: 50_000,
  })
  ourPaid: number;

  @ApiProperty({
    description: 'Paid in kobo, from the payment provider. 0 means no record',
    type: 'integer',
    example: 49_000,
  })
  providerPaid: number;

  @ApiProperty({
    description: 'Paid in kobo, from the ledger. 0 means no record',
    type: 'integer',
    example: 50_000,
  })
  ledgerPaid: number;

  @ApiProperty({
    description: 'Refunded in kobo, from our refunds',
    type: 'integer',
    example: 0,
  })
  ourRefunded: number;

  @ApiProperty({
    description: 'Refunded in kobo, from the payment provider',
    type: 'integer',
    example: 0,
  })
  providerRefunded: number;

  @ApiProperty({
    description: 'Refunded in kobo, from the ledger',
    type: 'integer',
    example: 0,
  })
  ledgerRefunded: number;
}

export class ReconciliationReportDto {
  @ApiProperty({
    format: 'uuid',
    example: '01942f3e-7c1d-7e30-b4c5-5d6e7f8a9b0c',
  })
  id: string;

  @ApiProperty({
    description: 'The day that was checked, in Nigerian time',
    type: String,
    format: 'date',
    example: '2027-01-01',
  })
  date: string;

  @ApiProperty({
    description: 'Payments where every source agrees',
    type: 'integer',
    example: 41,
  })
  matched: number;

  @ApiProperty({
    description: 'Payments missing from at least one source',
    type: 'integer',
    example: 0,
  })
  unmatched: number;

  @ApiProperty({
    description: 'Payments with different amounts',
    type: 'integer',
    example: 1,
  })
  amountMismatch: number;

  @ApiProperty({
    description: 'Details of the first 100 problems. Empty if all is well',
    type: [ReconciliationProblemDto],
  })
  problems: ReconciliationProblemDto[];

  @ApiProperty({
    description: 'When the check ran',
    example: '2027-01-02T00:00:00.000Z',
  })
  createdAt: Date;
}

export class ReconciliationReportPageDto {
  @ApiProperty({ type: [ReconciliationReportDto] })
  data: ReconciliationReportDto[];

  @ApiProperty({
    description: 'Send as cursor to get the next page. null on the last page',
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
  })
  nextCursor: string | null;
}
