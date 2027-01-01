import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../generated/prisma/client.js';

export class InvitationDto {
  @ApiProperty({
    format: 'uuid',
    example: '01942f3e-7c1c-7d20-a1b2-4c5d6e7f8a9b',
  })
  id: string;

  @ApiProperty({ example: 'tunde@example.com' })
  email: string;

  @ApiProperty({ enum: UserRole, enumName: 'UserRole', example: 'DEVELOPER' })
  role: UserRole;

  @ApiProperty({
    description: 'When the link stops working',
    example: '2027-01-08T12:00:00.000Z',
  })
  expiresAt: Date;

  @ApiProperty({
    description: 'When this email was first invited',
    example: '2027-01-01T12:00:00.000Z',
  })
  createdAt: Date;
}
