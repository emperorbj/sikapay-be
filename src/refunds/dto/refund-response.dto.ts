import { ApiProperty } from '@nestjs/swagger';

export class RefundDto {
  @ApiProperty({
    format: 'uuid',
    example: '01942f3e-7c1d-7e30-b4c5-5d6e7f8a9b0c',
  })
  id: string;

  @ApiProperty({
    description: 'The payment that was refunded',
    example: 'txn_0123456789abcdef01234567',
  })
  reference: string;

  @ApiProperty({
    description: 'Amount refunded in kobo',
    type: 'integer',
    example: 20_000,
  })
  amount: number;

  @ApiProperty({ example: 'NGN' })
  currency: string;

  @ApiProperty({ example: '2027-01-02T12:00:00.000Z' })
  createdAt: Date;
}
