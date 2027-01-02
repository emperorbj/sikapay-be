import { ApiProperty } from '@nestjs/swagger';
import { LedgerDirection } from '../../generated/prisma/client.js';

export const WALLET_ACCOUNTS = [
  'MERCHANT_PENDING',
  'MERCHANT_AVAILABLE',
] as const;

type WalletAccount = (typeof WALLET_ACCOUNTS)[number];

export class WalletDto {
  @ApiProperty({ example: 'NGN' })
  currency: string;

  @ApiProperty({
    description: 'Earned but not yet ready to be paid out, in kobo',
    type: 'integer',
    example: 482_500,
  })
  pendingBalance: number;

  @ApiProperty({
    description: 'Ready to be paid out, in kobo',
    type: 'integer',
    example: 0,
  })
  availableBalance: number;
}

export class WalletEntryDto {
  @ApiProperty({
    format: 'uuid',
    example: '01942f3e-7c1d-7e30-b4c5-5d6e7f8a9b0c',
  })
  id: string;

  @ApiProperty({
    description: 'The payment that caused this entry',
    example: 'txn_0123456789abcdef01234567',
  })
  reference: string;

  @ApiProperty({
    description: 'The balance this entry changed',
    enum: WALLET_ACCOUNTS,
    example: 'MERCHANT_PENDING',
  })
  account: WalletAccount;

  @ApiProperty({
    description: 'CREDIT adds to the balance, DEBIT takes from it',
    enum: LedgerDirection,
    enumName: 'LedgerDirection',
    example: 'CREDIT',
  })
  direction: LedgerDirection;

  @ApiProperty({
    description: 'Amount in kobo, after the fee',
    type: 'integer',
    example: 482_500,
  })
  amount: number;

  @ApiProperty({ example: '2027-01-01T12:05:00.000Z' })
  createdAt: Date;
}

export class WalletEntryPageDto {
  @ApiProperty({ type: [WalletEntryDto] })
  data: WalletEntryDto[];

  @ApiProperty({
    description: 'Send as cursor to get the next page. null on the last page',
    type: String,
    format: 'uuid',
    nullable: true,
    example: '01942f3e-7c1d-7e30-b4c5-5d6e7f8a9b0c',
  })
  nextCursor: string | null;
}
