import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { hours, Throttle } from '@nestjs/throttler';
import { CurrentUserDto } from '../auth/dto/current-user.dto.js';
import { JwtAuthProvider } from '../auth/jwt-auth.provider.js';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { CreateInvitationDto } from './dto/create-invitation.dto.js';
import { InvitationDto } from './dto/invitation-response.dto.js';
import { InvitationPolicy } from './invitation.policy.js';
import { InvitationsService } from './invitations.service.js';

@ApiTags('Invitations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  description: 'The token is missing, invalid or expired',
  type: ErrorResponseDto,
})
@ApiForbiddenResponse({
  description: 'Your role is not OWNER or ADMIN',
  type: ErrorResponseDto,
})
@ApiTooManyRequestsResponse({
  description: 'More than 100 requests from one IP address in a minute',
  type: ErrorResponseDto,
})
@Authenticate({ providers: [JwtAuthProvider] })
@Can(InvitationPolicy, 'manage')
@Controller('v1/invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: hours(1) } })
  @ApiOperation({
    summary: 'Invite someone to your business',
    description:
      'Emails a link that lasts 7 days. Inviting the same email again replaces the previous link and role. Your own email must be verified.',
  })
  @ApiCreatedResponse({ description: 'Invitation sent', type: InvitationDto })
  @ApiBadRequestResponse({
    description: 'The email or role is missing or invalid',
    type: ValidationErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description:
      'Your role is not OWNER or ADMIN, your email is not verified, or you are an ADMIN inviting an ADMIN',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'The email already has a Sikapay account',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 20 invitations from one IP address in an hour',
    type: ErrorResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'The email could not be sent. Invite them again to retry',
    type: ErrorResponseDto,
  })
  create(
    @CurrentUser() user: CurrentUserDto,
    @Body() dto: CreateInvitationDto,
  ): Promise<InvitationDto> {
    return this.invitations.create(user, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List pending invitations',
    description:
      'Newest first. Leaves out accepted, cancelled and expired ones.',
  })
  @ApiOkResponse({ description: 'Pending invitations', type: [InvitationDto] })
  list(
    @CurrentUser('merchantId') merchantId: string,
  ): Promise<InvitationDto[]> {
    return this.invitations.list(merchantId);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Cancel an invitation',
    description: 'The emailed link stops working immediately.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID of an invitation' })
  @ApiNoContentResponse({ description: 'Invitation cancelled' })
  @ApiBadRequestResponse({
    description: 'The ID is not a valid UUID',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'No invitation with this ID belongs to your business',
    type: ErrorResponseDto,
  })
  cancel(
    @CurrentUser('merchantId') merchantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.invitations.cancel(merchantId, id);
  }
}
