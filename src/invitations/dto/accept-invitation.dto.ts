import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';
import { trim } from '../../common/trim.js';

export class AcceptInvitationDto {
  @ApiProperty({
    description: 'The token from the link in the invitation email',
    example: 'EXAMPLE-TOKEN-EXAMPLE-TOKEN-EXAMPLE-TOKEN-E',
    minLength: 43,
    maxLength: 43,
    pattern: '^[A-Za-z0-9_-]{43}$',
  })
  @Matches(/^[A-Za-z0-9_-]{43}$/, {
    message: 'token must be the token from the invitation email',
  })
  token: string;

  @ApiProperty({
    description: 'Full name',
    example: 'Tunde Bello',
    minLength: 2,
    maxLength: 100,
  })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiProperty({
    description: 'Login password',
    example: 'correct-horse-battery',
    format: 'password',
    minLength: 12,
    maxLength: 128,
    writeOnly: true,
  })
  @IsString()
  @Length(12, 128)
  password: string;
}
