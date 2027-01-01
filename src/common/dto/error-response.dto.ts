import { ApiProperty } from '@nestjs/swagger';

export class ErrorResponseDto {
  @ApiProperty({ description: 'HTTP status code', example: 409 })
  statusCode: number;

  @ApiProperty({
    description: 'What went wrong',
    example: 'An account with this email already exists',
  })
  message: string;

  @ApiProperty({
    description: 'HTTP status name',
    example: 'Conflict',
    required: false,
  })
  error?: string;

  @ApiProperty({
    description: 'Code for the exact cause, on some login errors',
    example: 'missing_credentials',
    required: false,
  })
  errorCode?: string;

  @ApiProperty({
    description: 'Code for the exact cause, on idempotency errors',
    example: 'IDEMPOTENCY_KEY_REUSED',
    required: false,
  })
  code?: string;
}

export class ValidationErrorResponseDto {
  @ApiProperty({ description: 'HTTP status code', example: 400 })
  statusCode: number;

  @ApiProperty({
    description:
      'One message per failed rule, or a single message for broken JSON',
    oneOf: [{ type: 'array', items: { type: 'string' } }, { type: 'string' }],
    example: ['password must be longer than or equal to 12 characters'],
  })
  message: string[] | string;

  @ApiProperty({ description: 'HTTP status name', example: 'Bad Request' })
  error: string;
}
