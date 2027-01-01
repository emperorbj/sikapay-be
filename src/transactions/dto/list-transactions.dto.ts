import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { TransactionStatus } from '../../generated/prisma/client.js';

export class ListTransactionsDto {
  @ApiProperty({
    description: 'Only return transactions with this status',
    enum: TransactionStatus,
    enumName: 'TransactionStatus',
    required: false,
  })
  @IsOptional()
  @IsEnum(TransactionStatus)
  status?: TransactionStatus;

  @ApiProperty({
    description: 'How many to return',
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 20,
    required: false,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;

  @ApiProperty({
    description: 'nextCursor from the previous page. Leave out for page one',
    format: 'uuid',
    required: false,
  })
  @IsOptional()
  @IsUUID()
  cursor?: string;
}
