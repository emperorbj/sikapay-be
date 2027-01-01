import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../generated/prisma/client.js';

export class RegisteredMerchantDto {
  @ApiProperty({
    format: 'uuid',
    example: '01942f3e-7c1a-7b60-9d2e-3f4a5b6c7d8e',
  })
  id: string;

  @ApiProperty({ example: 'Ada Stores' })
  businessName: string;

  @ApiProperty({ example: '2027-01-01T12:00:00.000Z' })
  createdAt: Date;
}

export class RegisteredUserDto {
  @ApiProperty({
    format: 'uuid',
    example: '01942f3e-7c1b-7a10-8c3d-1a2b3c4d5e6f',
  })
  id: string;

  @ApiProperty({ example: 'Ada Obi' })
  name: string;

  @ApiProperty({ example: 'ada@example.com' })
  email: string;

  @ApiProperty({ enum: UserRole, enumName: 'UserRole', example: 'OWNER' })
  role: UserRole;
}

export class RegisterResponseDto {
  @ApiProperty({ type: RegisteredMerchantDto })
  merchant: RegisteredMerchantDto;

  @ApiProperty({ type: RegisteredUserDto })
  user: RegisteredUserDto;
}
