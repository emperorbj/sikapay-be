import { ApiProperty } from '@nestjs/swagger';

export class LoginResponseDto {
  @ApiProperty({
    description: 'Send as "Authorization: Bearer <token>"',
    example: 'header.payload.signature',
  })
  accessToken: string;

  @ApiProperty({ description: 'Token lifetime in seconds', example: 3600 })
  expiresIn: number;
}
