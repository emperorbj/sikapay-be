import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length } from 'class-validator';
import { normalizeEmail } from '../normalize-email.js';

export class LoginDto {
  @ApiProperty({
    description: 'Login email. Not case-sensitive',
    example: 'ada@example.com',
    format: 'email',
    maxLength: 254,
  })
  @Transform(({ value }) => normalizeEmail(value))
  @IsEmail()
  email: string;

  @ApiProperty({
    description: 'Login password',
    example: 'correct-horse-battery',
    format: 'password',
    minLength: 1,
    maxLength: 128,
    writeOnly: true,
  })
  @IsString()
  @Length(1, 128)
  password: string;
}
