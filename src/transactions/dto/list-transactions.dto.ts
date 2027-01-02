import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto.js';
import { TransactionStatus } from '../../generated/prisma/client.js';

export class ListTransactionsDto extends PageQueryDto {
  @ApiProperty({
    description: 'Only return transactions with this status',
    enum: TransactionStatus,
    enumName: 'TransactionStatus',
    required: false,
  })
  @IsOptional()
  @IsEnum(TransactionStatus)
  status?: TransactionStatus;
}
