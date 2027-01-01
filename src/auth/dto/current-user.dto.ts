import { ApiProperty } from '@nestjs/swagger';
import { RegisteredUserDto } from './register-response.dto.js';

export class CurrentUserDto extends RegisteredUserDto {
  @ApiProperty({
    description: 'The merchant this user belongs to',
    format: 'uuid',
    example: '01942f3e-7c1a-7b60-9d2e-3f4a5b6c7d8e',
  })
  merchantId: string;

  @ApiProperty({
    description: 'When the email was verified, or null if it is not verified',
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2027-01-01T12:00:00.000Z',
  })
  emailVerifiedAt: Date | null;
}

export interface ApiKeyCaller {
  apiKeyId: string;
  merchantId: string;
}

// Tells the auth package who can call the API: a logged-in user or an API key.
declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: CurrentUserDto | ApiKeyCaller;
    refreshTokens: false;
  }
}
