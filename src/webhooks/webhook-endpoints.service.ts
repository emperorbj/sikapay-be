import { ConflictException, Injectable } from '@nestjs/common';
import { type WebhookEndpoint, WebhookEndpoints } from '@nestjs/webhooks';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  CreatedWebhookEndpointDto,
  UpdateWebhookEndpointDto,
  WebhookEndpointDto,
  WebhookSecretDto,
} from './dto/webhook-endpoint.dto.js';

const toDto = (endpoint: WebhookEndpoint) => ({
  id: endpoint.id,
  url: endpoint.url,
  enabled: endpoint.enabled,
  disabledReason: endpoint.disabledReason,
  createdAt: new Date(endpoint.createdAt),
});

// The package calls the owner of an endpoint its tenant. Ours is the merchant.
@Injectable()
export class WebhookEndpointsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly endpoints: WebhookEndpoints,
  ) {}

  create(merchantId: string, url: string): Promise<CreatedWebhookEndpointDto> {
    return this.prisma.$transaction(async (tx) => {
      // One request at a time per merchant, so two can't both find no endpoint.
      await tx.$queryRaw`SELECT id FROM merchants WHERE id = ${merchantId}::uuid FOR NO KEY UPDATE`;

      const existing = await this.endpoints.list({ tenant: merchantId });
      if (existing.length > 0) {
        throw new ConflictException('You already have a webhook endpoint');
      }

      const endpoint = await this.endpoints.create({
        tenant: merchantId,
        url,
        eventTypes: ['*'],
      });
      return { ...toDto(endpoint), secret: endpoint.secret };
    });
  }

  async list(merchantId: string): Promise<WebhookEndpointDto[]> {
    const endpoints = await this.endpoints.list({ tenant: merchantId });
    return endpoints.map(toDto);
  }

  async update(
    merchantId: string,
    id: string,
    { url, enabled }: UpdateWebhookEndpointDto,
  ): Promise<WebhookEndpointDto> {
    return toDto(
      await this.endpoints.update(id, { url, enabled }, { tenant: merchantId }),
    );
  }

  async rotateSecret(
    merchantId: string,
    id: string,
  ): Promise<WebhookSecretDto> {
    return {
      secret: await this.endpoints.rotateSecret(id, { tenant: merchantId }),
    };
  }

  delete(merchantId: string, id: string): Promise<void> {
    return this.endpoints.delete(id, { tenant: merchantId });
  }
}
