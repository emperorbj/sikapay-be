import { ApiProperty, PickType } from '@nestjs/swagger';
import type {
  WebhookDeliveryFailureReason,
  WebhookDeliveryStatus,
} from '@nestjs/webhooks';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PageQueryDto } from '../../common/dto/page-query.dto.js';
import { WEBHOOK_EVENTS } from '../webhook-events.js';

const STATUSES: WebhookDeliveryStatus[] = ['pending', 'succeeded', 'failed'];
const FAILURE_REASONS: WebhookDeliveryFailureReason[] = [
  'exhausted',
  'rejected',
  'endpoint-disabled',
  'endpoint-deleted',
];
const MAX_OFFSET = 1_000_000;

export class ListWebhookDeliveriesDto extends PickType(PageQueryDto, [
  'limit',
]) {
  @ApiProperty({
    description: 'nextOffset from the previous page. Leave out for page one',
    type: 'integer',
    minimum: 0,
    maximum: MAX_OFFSET,
    default: 0,
    required: false,
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_OFFSET)
  offset: number = 0;

  @ApiProperty({
    description: 'Only return deliveries with this status',
    enum: STATUSES,
    required: false,
  })
  @IsOptional()
  @IsIn(STATUSES)
  status?: WebhookDeliveryStatus;
}

export class WebhookDeliveryDto {
  @ApiProperty({ example: 'example-delivery-id' })
  id: string;

  @ApiProperty({
    description:
      'The webhook-id header your server received. It stays the same on every attempt and replay',
    example: 'msg_example',
  })
  webhookId: string;

  @ApiProperty({ enum: WEBHOOK_EVENTS, example: 'charge.success' })
  type: string;

  @ApiProperty({
    description:
      'pending: waiting to be sent or tried again. succeeded: your server answered 2xx. failed: we stopped trying',
    enum: STATUSES,
    example: 'failed',
  })
  status: WebhookDeliveryStatus;

  @ApiProperty({
    description:
      'Why we stopped trying: exhausted (all 6 attempts failed), rejected (your server answered 410, or the URL points to a private address), endpoint-disabled or endpoint-deleted. null unless failed',
    enum: FAILURE_REASONS,
    nullable: true,
    example: 'exhausted',
  })
  failureReason: WebhookDeliveryFailureReason | null;

  @ApiProperty({
    description: 'Attempts so far. A replay starts again from 0',
    type: 'integer',
    example: 6,
  })
  attempts: number;

  @ApiProperty({
    description:
      'Status code your server last answered with. null if it never answered',
    type: 'integer',
    nullable: true,
    example: 500,
  })
  lastStatusCode: number | null;

  @ApiProperty({
    description: 'When we will try next. null unless pending',
    type: String,
    format: 'date-time',
    nullable: true,
    example: null,
  })
  nextAttemptAt: Date | null;

  @ApiProperty({ example: '2027-01-02T12:00:00.000Z' })
  createdAt: Date;
}

export class WebhookDeliveryPageDto {
  @ApiProperty({ type: [WebhookDeliveryDto] })
  data: WebhookDeliveryDto[];

  @ApiProperty({
    description: 'Send as offset to get the next page. null on the last page',
    type: 'integer',
    nullable: true,
    example: 20,
  })
  nextOffset: number | null;
}

export class WebhookAttemptDto {
  @ApiProperty({
    description: 'Starts again from 1 after a replay',
    type: 'integer',
    example: 1,
  })
  attempt: number;

  @ApiProperty({ example: '2027-01-02T12:00:01.000Z' })
  sentAt: Date;

  @ApiProperty({
    description: 'How long it took, in milliseconds',
    type: 'integer',
    example: 240,
  })
  durationMs: number;

  @ApiProperty({
    description:
      'Status code your server answered with. null if it did not answer',
    type: 'integer',
    nullable: true,
    example: 500,
  })
  statusCode: number | null;

  @ApiProperty({
    description: 'What went wrong. null if it succeeded',
    type: String,
    nullable: true,
    example: 'WebhookResponseError: Endpoint responded 500',
  })
  error: string | null;
}

export class WebhookDeliveryDetailsDto extends WebhookDeliveryDto {
  @ApiProperty({
    description: 'The event we sent',
    type: 'object',
    additionalProperties: true,
    example: {
      type: 'charge.success',
      timestamp: '2027-01-02T12:00:00.000Z',
      data: { reference: 'txn_0123456789abcdef01234567', amount: 50_000 },
    },
  })
  event: unknown;

  @ApiProperty({
    description: 'Every attempt, oldest first, including those before a replay',
    type: [WebhookAttemptDto],
  })
  history: WebhookAttemptDto[];
}
