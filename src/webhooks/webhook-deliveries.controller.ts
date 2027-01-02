import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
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
  ListWebhookDeliveriesDto,
  WebhookDeliveryDetailsDto,
  WebhookDeliveryDto,
  WebhookDeliveryPageDto,
} from './dto/webhook-delivery.dto.js';
import { WebhookDeliveriesService } from './webhook-deliveries.service.js';
import { WebhookPolicy } from './webhook.policy.js';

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
@Controller('v1/webhooks/deliveries')
export class WebhookDeliveriesController {
  constructor(private readonly deliveries: WebhookDeliveriesService) {}

  @Get()
  @ApiOperation({
    summary: 'List webhook deliveries',
    description:
      'Every event we sent, or are trying to send, to your webhook URL. Newest first, one page at a time. Deleted 30 days after they finish.',
  })
  @ApiOkResponse({ description: 'One page', type: WebhookDeliveryPageDto })
  @ApiBadRequestResponse({
    description: 'A query parameter is invalid or not allowed',
    type: ValidationErrorResponseDto,
  })
  list(
    @CurrentUser('merchantId') merchantId: string,
    @Query() query: ListWebhookDeliveriesDto,
  ): Promise<WebhookDeliveryPageDto> {
    return this.deliveries.list(merchantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Show one webhook delivery',
    description: 'Includes the event we sent and the result of every attempt.',
  })
  @ApiParam({ name: 'id', description: 'ID of the delivery' })
  @ApiOkResponse({
    description: 'The delivery',
    type: WebhookDeliveryDetailsDto,
  })
  @ApiNotFoundResponse({
    description: 'No delivery with this ID belongs to your business',
    type: ErrorResponseDto,
  })
  get(
    @CurrentUser('merchantId') merchantId: string,
    @Param('id') id: string,
  ): Promise<WebhookDeliveryDetailsDto> {
    return this.deliveries.get(merchantId, id);
  }

  @Post(':id/replay')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Send a webhook again',
    description:
      'Works for any delivery, even one that succeeded. Sends the same event with the same webhook-id, usually within seconds, with 6 new attempts. It fails if your webhook URL is now turned off or deleted.',
  })
  @ApiParam({ name: 'id', description: 'ID of the delivery' })
  @ApiAcceptedResponse({
    description: 'It will be sent again',
    type: WebhookDeliveryDto,
  })
  @ApiNotFoundResponse({
    description: 'No delivery with this ID belongs to your business',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'It is being sent right now. Wait a minute, then try again',
    type: ErrorResponseDto,
  })
  replay(
    @CurrentUser('merchantId') merchantId: string,
    @Param('id') id: string,
  ): Promise<WebhookDeliveryDto> {
    return this.deliveries.replay(merchantId, id);
  }
}
