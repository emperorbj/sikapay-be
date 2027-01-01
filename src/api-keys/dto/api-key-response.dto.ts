import { ApiProperty } from '@nestjs/swagger';

export class ApiKeyDto {
  @ApiProperty({
    format: 'uuid',
    example: '01942f3e-7c1c-7d20-8a4e-2b3c4d5e6f70',
  })
  id: string;

  @ApiProperty({ example: 'Online store' })
  name: string;

  @ApiProperty({
    description: 'Identifies the merchant. Safe to show publicly',
    example: 'pk_test_example',
  })
  publicKey: string;

  @ApiProperty({
    description: 'Last 4 characters of the secret key',
    example: '9f2c',
  })
  secretKeyLast4: string;

  @ApiProperty({
    description: 'When the key was last used, or null if never',
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  lastUsedAt: Date | null;

  @ApiProperty({
    description: 'When the key was revoked, or null if it is active',
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  revokedAt: Date | null;

  @ApiProperty({ example: '2027-01-01T12:00:00.000Z' })
  createdAt: Date;
}

export class CreatedApiKeyDto extends ApiKeyDto {
  @ApiProperty({
    description: 'Shown only in this response. Store it securely',
    example: 'sk_test_example',
  })
  secretKey: string;
}
