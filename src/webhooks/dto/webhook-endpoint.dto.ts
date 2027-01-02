import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsString, MaxLength, ValidateIf } from 'class-validator';

const MAX_URL_LENGTH = 2048;

export class CreateWebhookEndpointDto {
  @ApiProperty({
    description:
      'Where to send events. Must be a public https:// address without a username or password',
    example: 'https://shop.example.com/webhooks/sikapay',
    maxLength: MAX_URL_LENGTH,
  })
  @IsString()
  @MaxLength(MAX_URL_LENGTH)
  url: string;
}

export class UpdateWebhookEndpointDto {
  @ApiPropertyOptional({
    description:
      'The new address. Must be a public https:// address without a username or password',
    example: 'https://shop.example.com/webhooks/sikapay',
    maxLength: MAX_URL_LENGTH,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(MAX_URL_LENGTH)
  url?: string;

  @ApiPropertyOptional({
    description:
      'false stops events. true starts them again. Events from while it was off are not sent later',
    example: true,
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  enabled?: boolean;
}

export class WebhookSecretDto {
  @ApiProperty({
    description:
      'Use it to check that events come from Sikapay. Shown only now, so save it',
    example: 'whsec_example',
  })
  secret: string;
}

export class WebhookEndpointDto {
  @ApiProperty({ example: 'example-endpoint-id' })
  id: string;

  @ApiProperty({ example: 'https://shop.example.com/webhooks/sikapay' })
  url: string;

  @ApiProperty({ description: 'false when no events are sent', example: true })
  enabled: boolean;

  @ApiProperty({
    description:
      'Why it is off: manual (you turned it off), failing (every attempt failed for 5 days) or gone (your server answered 410). null while it is on',
    enum: ['manual', 'failing', 'gone'],
    nullable: true,
    example: null,
  })
  disabledReason: 'manual' | 'failing' | 'gone' | null;

  @ApiProperty({ example: '2027-01-02T12:00:00.000Z' })
  createdAt: Date;
}

export class CreatedWebhookEndpointDto extends WebhookEndpointDto {
  @ApiProperty({
    description:
      'Use it to check that events come from Sikapay. Shown only now, so save it',
    example: 'whsec_example',
  })
  secret: string;
}
