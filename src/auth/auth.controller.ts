import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { hours, minutes, Throttle } from '@nestjs/throttler';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { AuthService } from './auth.service.js';
import { CurrentUserDto } from './dto/current-user.dto.js';
import { LoginResponseDto } from './dto/login-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterResponseDto } from './dto/register-response.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { LimitLoginAttempts } from './login-throttler.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: hours(1) } })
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
  @ApiTooManyRequestsResponse({
    description: 'More than 10 registrations from one IP address in an hour',
    type: ErrorResponseDto,
  })
  register(@Body() dto: RegisterDto): Promise<RegisterResponseDto> {
    return this.authService.register(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @LimitLoginAttempts(true)
  @Throttle({ default: { limit: 30, ttl: minutes(15) } })
  @ApiOperation({
    summary: 'Log in',
    description:
      'Returns an access token that lasts 1 hour. Public: no authentication needed.',
  })
  @ApiOkResponse({ description: 'Logged in', type: LoginResponseDto })
  @ApiBadRequestResponse({
    description: 'A field is missing, invalid or not allowed',
    type: ValidationErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Wrong email or password. The response does not say which',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description:
      'More than 5 attempts for one email, or 30 in total, from one IP address in 15 minutes',
    type: ErrorResponseDto,
  })
  login(@Body() dto: LoginDto): Promise<LoginResponseDto> {
    return this.authService.login(dto);
  }

  @Can.Anyone()
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Get the logged-in user',
    description: 'Requires an access token from POST /auth/login.',
  })
  @ApiOkResponse({ description: 'The logged-in user', type: CurrentUserDto })
  @ApiUnauthorizedResponse({
    description: 'The token is missing, invalid or expired',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 100 requests from one IP address in a minute',
    type: ErrorResponseDto,
  })
  me(@CurrentUser() user: CurrentUserDto): CurrentUserDto {
    return user;
  }
}
