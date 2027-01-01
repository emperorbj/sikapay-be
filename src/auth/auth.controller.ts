import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { AuthService } from './auth.service.js';
import { RegisterResponseDto } from './dto/register-response.dto.js';
import { RegisterDto } from './dto/register.dto.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @ApiOperation({
    summary: 'Register a merchant',
    description:
      'Creates a merchant and its owner account together. Public: no authentication needed. Does not log the user in.',
  })
  @ApiCreatedResponse({
    description: 'Merchant and owner created',
    type: RegisterResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'A field is missing, invalid or not allowed',
    type: ValidationErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'The email already belongs to an account',
    type: ErrorResponseDto,
  })
  register(@Body() dto: RegisterDto): Promise<RegisterResponseDto> {
    return this.authService.register(dto);
  }
}
