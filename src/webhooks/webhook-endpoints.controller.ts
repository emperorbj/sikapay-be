import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseFilters,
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
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthProvider } from '../auth/jwt-auth.provider.js';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import {
  CreatedWebhookEndpointDto,
  CreateWebhookEndpointDto,
  UpdateWebhookEndpointDto,
  WebhookEndpointDto,
  WebhookSecretDto,
} from './dto/webhook-endpoint.dto.js';
import { WebhookEndpointsService } from './webhook-endpoints.service.js';
import { WebhookPolicy } from './webhook.policy.js';
import { WebhooksErrorFilter } from './webhooks-error.filter.js';

@ApiTags('Webhooks')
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
@Can(WebhookPolicy, 'manage')
@UseFilters(WebhooksErrorFilter)
@Controller('v1/webhooks/endpoints')
export class WebhookEndpointsController {
  constructor(private readonly endpoints: WebhookEndpointsService) {}

  @Post()
  @ApiOperation({
    summary: 'Register your webhook URL',
    description:
      'We POST charge.success, charge.failed and refund.processed events to this URL as JSON: type, timestamp and data. Answer with a 2xx status within 15 seconds, or we try again, up to 6 times over as long as 13 hours. Check every event with the webhook-id, webhook-timestamp and webhook-signature headers and your secret, using any Standard Webhooks library. The same event can arrive twice, so ignore a webhook-id you have already handled. You can have one URL. The secret is shown once.',
  })
  @ApiCreatedResponse({
    description: 'URL registered',
    type: CreatedWebhookEndpointDto,
  })
  @ApiBadRequestResponse({
    description:
      'The URL is missing, is not https://, contains a username or password, or points to a private address, or an unknown field was sent',
    type: ValidationErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'You already have a webhook URL. Update or delete it instead',
    type: ErrorResponseDto,
  })
  create(
    @CurrentUser('merchantId') merchantId: string,
    @Body() dto: CreateWebhookEndpointDto,
  ): Promise<CreatedWebhookEndpointDto> {
    return this.endpoints.create(merchantId, dto.url);
  }

  @Get()
  @ApiOperation({
    summary: 'Show your webhook URL',
    description: 'A list with one item, or none. Never returns the secret.',
  })
  @ApiOkResponse({
    description: 'Your webhook URL',
    type: [WebhookEndpointDto],
  })
  list(
    @CurrentUser('merchantId') merchantId: string,
  ): Promise<WebhookEndpointDto[]> {
    return this.endpoints.list(merchantId);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Change your webhook URL, or turn it on or off',
    description: 'Send only what changes. The secret stays the same.',
  })
  @ApiParam({ name: 'id', description: 'ID of your endpoint' })
  @ApiOkResponse({ description: 'Updated', type: WebhookEndpointDto })
  @ApiBadRequestResponse({
    description: 'A field is invalid or not allowed',
    type: ValidationErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'No endpoint with this ID belongs to your business',
    type: ErrorResponseDto,
  })
  update(
    @CurrentUser('merchantId') merchantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateWebhookEndpointDto,
  ): Promise<WebhookEndpointDto> {
    return this.endpoints.update(merchantId, id, dto);
  }

  @Post(':id/rotate-secret')
  @ApiOperation({
    summary: 'Get a new webhook secret',
    description:
      'For 24 hours, events are signed with both the old and the new secret, so you can switch without missing any.',
  })
  @ApiParam({ name: 'id', description: 'ID of your endpoint' })
  @ApiCreatedResponse({ description: 'New secret', type: WebhookSecretDto })
  @ApiNotFoundResponse({
    description: 'No endpoint with this ID belongs to your business',
    type: ErrorResponseDto,
  })
  rotateSecret(
    @CurrentUser('merchantId') merchantId: string,
    @Param('id') id: string,
  ): Promise<WebhookSecretDto> {
    return this.endpoints.rotateSecret(merchantId, id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Delete your webhook URL',
    description: 'Events that are still waiting to be sent are dropped.',
  })
  @ApiParam({ name: 'id', description: 'ID of your endpoint' })
  @ApiNoContentResponse({ description: 'Deleted' })
  @ApiNotFoundResponse({
    description: 'No endpoint with this ID belongs to your business',
    type: ErrorResponseDto,
  })
  delete(
    @CurrentUser('merchantId') merchantId: string,
    @Param('id') id: string,
  ): Promise<void> {
    return this.endpoints.delete(merchantId, id);
  }
}
