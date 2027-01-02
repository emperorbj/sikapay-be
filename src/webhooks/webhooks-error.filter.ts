import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import {
  InvalidWebhookEndpointError,
  WebhookEndpointNotFoundError,
} from '@nestjs/webhooks';

// The package throws its own errors. Without this, they would become 500s.
@Catch(InvalidWebhookEndpointError, WebhookEndpointNotFoundError)
export class WebhooksErrorFilter extends BaseExceptionFilter {
  override catch(
    error: InvalidWebhookEndpointError | WebhookEndpointNotFoundError,
    host: ArgumentsHost,
  ): void {
    super.catch(
      error instanceof WebhookEndpointNotFoundError
        ? new NotFoundException('Webhook endpoint not found')
        : new BadRequestException(error.message),
      host,
    );
  }
}
