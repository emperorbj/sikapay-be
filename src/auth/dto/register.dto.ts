import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length } from 'class-validator';

const trim = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim() : value;

const normalizeEmail = (value: unknown): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @ApiProperty({
    description: 'Name of the business',
    example: 'Ada Stores',
    minLength: 2,
    maxLength: 100,
  })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(2, 100)
  businessName: string;

  @ApiProperty({
    description: 'Full name of the account owner',
    example: 'Ada Obi',
    minLength: 2,
    maxLength: 100,
  })
  @Transform(({ value }) => trim(value))
  @IsString()
  @Length(2, 100)
  name: string;

  @ApiProperty({
    description: 'Login email of the owner. Saved in lowercase',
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
    minLength: 12,
    maxLength: 128,
    writeOnly: true,
  })
  @IsString()
  @Length(12, 128)
  password: string;
}
