import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsNotEmpty, IsOptional, IsString, Min } from 'class-validator';

export class CreateRefundDto {
  @ApiProperty({
    description: 'The reference of the payment to refund',
    example: 'txn_0123456789abcdef01234567',
  })
  @IsString()
  @IsNotEmpty()
  reference: string;

  @ApiPropertyOptional({
    description:
      'Amount to refund in kobo, as a whole number. Cannot exceed what is left of the payment. Leave it out to refund everything that is left',
    type: 'integer',
    example: 20_000,
    minimum: 1,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  amount?: number;
}
