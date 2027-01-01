import { ApiProperty } from '@nestjs/swagger';

export class ErrorResponseDto {
  @ApiProperty({ description: 'HTTP status code', example: 409 })
  statusCode: number;

  @ApiProperty({
    description: 'What went wrong',
    example: 'An account with this email already exists',
  })
  message: string;

  @ApiProperty({ description: 'HTTP status name', example: 'Conflict' })
  error: string;
}

export class ValidationErrorResponseDto {
  @ApiProperty({ description: 'HTTP status code', example: 400 })
  statusCode: number;

  @ApiProperty({
    description: 'One message per failed rule',
    type: [String],
    example: ['password must be longer than or equal to 12 characters'],
  })
  message: string[];

  @ApiProperty({ description: 'HTTP status name', example: 'Bad Request' })
  error: string;
}
