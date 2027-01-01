import { ApiProperty } from '@nestjs/swagger';
import { RegisteredUserDto } from './register-response.dto.js';

export class CurrentUserDto extends RegisteredUserDto {
  @ApiProperty({
    description: 'The merchant this user belongs to',
    format: 'uuid',
    example: '01942f3e-7c1a-7b60-9d2e-3f4a5b6c7d8e',
  })
  merchantId: string;
}

// Tells the auth package what our logged-in user looks like.
declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: CurrentUserDto;
    refreshTokens: false;
  }
}
