import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn } from 'class-validator';
import { normalizeEmail } from '../../auth/normalize-email.js';
import { UserRole } from '../../generated/prisma/client.js';

const INVITABLE_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.DEVELOPER,
  UserRole.VIEWER,
];

export class CreateInvitationDto {
  @ApiProperty({
    description: 'Email of the person to invite. Saved in lowercase',
    example: 'tunde@example.com',
    format: 'email',
    maxLength: 254,
  })
  @Transform(({ value }) => normalizeEmail(value))
  @IsEmail()
  email: string;

  @ApiProperty({
    description: 'Role they will have. Only an OWNER can invite an ADMIN',
    enum: INVITABLE_ROLES,
    example: 'DEVELOPER',
  })
  @IsIn(INVITABLE_ROLES)
  role: UserRole;
}
