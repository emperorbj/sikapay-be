import { Public } from '@nestjs/authentication';
import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import { RegisteredUserDto } from '../auth/dto/register-response.dto.js';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import { InvitationsService } from './invitations.service.js';

@ApiTags('Invitations')
@Controller('v1/invitations')
export class AcceptInvitationController {
  constructor(private readonly invitations: InvitationsService) {}

  @Public()
  @Post('accept')
  @Throttle({ default: { limit: 10, ttl: minutes(15) } })
  @ApiOperation({
    summary: 'Accept an invitation',
    description:
      'Creates an account in the business that sent the invitation, with the email and role from the invitation. Public: no authentication needed. Does not log the user in.',
  })
  @ApiCreatedResponse({
    description: 'Account created',
    type: RegisteredUserDto,
  })
  @ApiBadRequestResponse({
    description:
      'A field is invalid or not allowed, or the token is unknown, expired, replaced, cancelled or already used',
    type: ValidationErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'The email got an account after the invitation was sent',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 10 requests from one IP address in 15 minutes',
    type: ErrorResponseDto,
  })
  accept(@Body() dto: AcceptInvitationDto): Promise<RegisteredUserDto> {
    return this.invitations.accept(dto);
  }
}
