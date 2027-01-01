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
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthProvider } from '../auth/jwt-auth.provider.js';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { ApiKeyPolicy } from './api-key.policy.js';
import { ApiKeysService } from './api-keys.service.js';
import { ApiKeyDto, CreatedApiKeyDto } from './dto/api-key-response.dto.js';
import { CreateApiKeyDto } from './dto/create-api-key.dto.js';

@ApiTags('API keys')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  description: 'The token is missing, invalid or expired',
  type: ErrorResponseDto,
})
@ApiForbiddenResponse({
  description: 'Your role is not OWNER, ADMIN or DEVELOPER',
  type: ErrorResponseDto,
})
@ApiTooManyRequestsResponse({
  description: 'More than 100 requests from one IP address in a minute',
  type: ErrorResponseDto,
})
@Authenticate({ providers: [JwtAuthProvider] })
@Can(ApiKeyPolicy, 'manage')
@Controller('v1/api-keys')
export class ApiKeysController {
  constructor(private readonly apiKeys: ApiKeysService) {}

  @Post()
  @ApiOperation({
    summary: 'Create an API key',
    description: 'The secret key is returned once and cannot be shown again.',
  })
  @ApiCreatedResponse({ description: 'Key created', type: CreatedApiKeyDto })
  @ApiBadRequestResponse({
    description: 'The name is missing, invalid or an unknown field was sent',
    type: ValidationErrorResponseDto,
  })
  create(
    @CurrentUser('merchantId') merchantId: string,
    @Body() dto: CreateApiKeyDto,
  ): Promise<CreatedApiKeyDto> {
    return this.apiKeys.create(merchantId, dto.name);
  }

  @Get()
  @ApiOperation({
    summary: 'List API keys',
    description: 'Newest first, including revoked keys. Never returns secrets.',
  })
  @ApiOkResponse({ description: 'Your API keys', type: [ApiKeyDto] })
  list(@CurrentUser('merchantId') merchantId: string): Promise<ApiKeyDto[]> {
    return this.apiKeys.list(merchantId);
  }

  @Post(':id/rotate')
  @ApiOperation({
    summary: 'Rotate an API key',
    description:
      'Revokes the key immediately and returns a new one with the same name.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID of an active key' })
  @ApiCreatedResponse({ description: 'New key', type: CreatedApiKeyDto })
  @ApiBadRequestResponse({
    description: 'The ID is not a valid UUID',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'No active key with this ID belongs to your business',
    type: ErrorResponseDto,
  })
  rotate(
    @CurrentUser('merchantId') merchantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CreatedApiKeyDto> {
    return this.apiKeys.rotate(merchantId, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Revoke an API key',
    description: 'The key stops working immediately. This cannot be undone.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'ID of an active key' })
  @ApiNoContentResponse({ description: 'Key revoked' })
  @ApiBadRequestResponse({
    description: 'The ID is not a valid UUID',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'No active key with this ID belongs to your business',
    type: ErrorResponseDto,
  })
  revoke(
    @CurrentUser('merchantId') merchantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.apiKeys.revoke(merchantId, id);
  }
}
