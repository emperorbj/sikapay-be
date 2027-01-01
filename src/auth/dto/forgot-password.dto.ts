import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail } from 'class-validator';
import { normalizeEmail } from '../normalize-email.js';

export class ForgotPasswordDto {
  @ApiProperty({
    description: 'Login email. Not case-sensitive',
    example: 'ada@example.com',
    format: 'email',
    maxLength: 254,
  })
  @Transform(({ value }) => normalizeEmail(value))
  @IsEmail()
  email: string;
}
