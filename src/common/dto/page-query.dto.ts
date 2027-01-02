import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class PageQueryDto {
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
