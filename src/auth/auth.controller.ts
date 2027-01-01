import { Authenticate, CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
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
import { VerifyEmailDto } from './dto/verify-email.dto.js';
import { EmailVerificationService } from './email-verification.service.js';
import { JwtAuthProvider } from './jwt-auth.provider.js';
import { LimitLoginAttempts } from './login-throttler.js';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  @Public()
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: hours(1) } })
  @ApiOperation({
    summary: 'Register a merchant',
    description:
      'Creates a merchant and its owner account together, then emails a verification link. Registration still succeeds if the email cannot be sent. Public: no authentication needed. Does not log the user in.',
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

  @Authenticate({ providers: [JwtAuthProvider] })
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

  @Public()
  @Post('verify-email')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Verify an email address',
    description:
      'Uses the token from the verification email. Each token works once and lasts 24 hours. Public: no authentication needed.',
  })
  @ApiNoContentResponse({ description: 'Email verified' })
  @ApiBadRequestResponse({
    description:
      'The token is malformed, unknown, expired, replaced or already used',
    type: ValidationErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 100 requests from one IP address in a minute',
    type: ErrorResponseDto,
  })
  verifyEmail(@Body() dto: VerifyEmailDto): Promise<void> {
    return this.emailVerification.verify(dto.token);
  }

  @Authenticate({ providers: [JwtAuthProvider] })
  @Can.Anyone()
  @Post('resend-verification')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: hours(1) } })
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Send a new verification email',
    description:
      'Emails a new link to the logged-in user and cancels the previous one. Requires an access token from POST /auth/login.',
  })
  @ApiNoContentResponse({ description: 'Email sent' })
  @ApiUnauthorizedResponse({
    description: 'The token is missing, invalid or expired',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'The email is already verified',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 5 requests from one IP address in an hour',
    type: ErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'The email could not be sent',
    type: ErrorResponseDto,
  })
  resendVerification(@CurrentUser() user: CurrentUserDto): Promise<void> {
    return this.emailVerification.resendLink(user);
  }
}
