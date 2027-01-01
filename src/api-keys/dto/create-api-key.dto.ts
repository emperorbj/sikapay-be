import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';
import { trim } from '../../common/trim.js';

export class CreateApiKeyDto {
  @ApiProperty({
    description: 'A label to help you recognise the key',
    example: 'Online store',
    minLength: 2,
    maxLength: 50,
  })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(2, 50)
  name: string;
}
