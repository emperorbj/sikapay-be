import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import {
  WebhookDeliveries,
  type WebhookDelivery,
  type WebhookDeliveryDetails,
} from '@nestjs/webhooks';
import {
  ListWebhookDeliveriesDto,
  WebhookDeliveryDetailsDto,
  WebhookDeliveryDto,
  WebhookDeliveryPageDto,
} from './dto/webhook-delivery.dto.js';

const toDto = (delivery: WebhookDelivery) => ({
  id: delivery.id,
  webhookId: delivery.messageId,
  type: delivery.type,
  status: delivery.status,
  failureReason: delivery.failureReason,
  attempts: delivery.attempts,
  lastStatusCode: delivery.lastStatusCode,
  nextAttemptAt:
    delivery.nextAttemptAt === null ? null : new Date(delivery.nextAttemptAt),
  createdAt: new Date(delivery.createdAt),
});

@Injectable()
export class WebhookDeliveriesService {
  constructor(private readonly deliveries: WebhookDeliveries) {}

  async list(
    merchantId: string,
    { status, limit, offset }: ListWebhookDeliveriesDto,
  ): Promise<WebhookDeliveryPageDto> {
    const rows = await this.deliveries.list({
      tenant: merchantId,
      status,
      offset,
      limit: limit + 1, // one extra row tells us if there is another page
    });

    return {
      data: rows.slice(0, limit).map(toDto),
      nextOffset: rows.length > limit ? offset + limit : null,
    };
  }

  async get(
    merchantId: string,
    id: string,
  ): Promise<WebhookDeliveryDetailsDto> {
    const delivery = await this.find(merchantId, id);

    return {
      ...toDto(delivery),
      event: JSON.parse(delivery.message.body),
      history: delivery.history.map((attempt) => ({
        attempt: attempt.attempt,
        sentAt: new Date(attempt.at),
        durationMs: attempt.durationMs,
        statusCode: attempt.statusCode,
        error: attempt.error,
      })),
    };
  }

  async replay(merchantId: string, id: string): Promise<WebhookDeliveryDto> {
    await this.find(merchantId, id); // answers 404 if it isn't theirs

    const count = await this.deliveries.retry(id, { tenant: merchantId });
    if (count === 0) {
      throw new ConflictException('This webhook is being sent right now');
    }
    return toDto(await this.find(merchantId, id));
  }

  @Cron(CronExpression.EVERY_DAY_AT_MIDNIGHT, { waitForCompletion: true })
  async deleteOld(): Promise<void> {
    await this.deliveries.prune('30d');
  }

  private async find(
    merchantId: string,
    id: string,
  ): Promise<WebhookDeliveryDetails> {
    const delivery = await this.deliveries.get(id, { tenant: merchantId });
    if (!delivery) throw new NotFoundException('Webhook delivery not found');
    return delivery;
  }
}
