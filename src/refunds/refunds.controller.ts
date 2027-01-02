import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Post } from '@nestjs/common';
import { Idempotent } from '@nestjs/idempotency';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { CreateRefundDto } from './dto/create-refund.dto.js';
import { RefundDto } from './dto/refund-response.dto.js';
import { RefundPolicy } from './refund.policy.js';
import { RefundsService } from './refunds.service.js';

@ApiTags('Refunds')
@ApiBearerAuth('api-key')
@ApiBearerAuth()
@Controller('v1/refunds')
export class RefundsController {
  constructor(private readonly refunds: RefundsService) {}

  @Can(RefundPolicy, 'create')
  @Post()
  // Remembers only successful requests, so a rejected one can be corrected.
  @Idempotent({ required: true, storeIf: (status) => status < 400 })
  @ApiOperation({
    summary: 'Refund a payment',
    description:
      'Gives the customer some or all of their money back. The refund comes from your pending balance until the payment is settled, then from your available balance. The fee is not returned. Accepts a secret API key, or a login token from an OWNER or ADMIN. If you get no reply, send the same request with the same Idempotency-Key: you get the original response, not a second refund.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description:
      'A unique value for each new refund, such as a UUID. 1 to 255 printable ASCII characters. Remembered for 24 hours',
    required: true,
    schema: { type: 'string', minLength: 1, maxLength: 255 },
    example: '3f0c8a52-6d0e-4b57-9f43-1f2f6f0f8a11',
  })
  @ApiCreatedResponse({
    description: 'Refunded, or the original response to a repeat',
    type: RefundDto,
    headers: {
      'Idempotent-Replayed': {
        description: 'true when this is the original response to a repeat',
        schema: { type: 'string', example: 'true' },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'The Idempotency-Key is missing or invalid, or a field is missing, invalid or not allowed',
    type: ValidationErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'The key or token is missing, invalid, revoked or expired',
    type: ErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description: 'You are logged in, but your role is not OWNER or ADMIN',
    type: ErrorResponseDto,
  })
  @ApiNotFoundResponse({
    description: 'No payment with this reference belongs to your business',
    type: ErrorResponseDto,
  })
  @ApiConflictResponse({
    description:
      'The payment did not succeed or is already fully refunded, the amount is more than what is left of it, or your balance is too low. Also returned while the first request with this key is still running: wait for the seconds in the Retry-After header, then try again',
    type: ErrorResponseDto,
  })
  @ApiUnprocessableEntityResponse({
    description: 'This key was already used with different details',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 100 requests from one IP address in a minute',
    type: ErrorResponseDto,
  })
  create(
    @CurrentUser('merchantId') merchantId: string,
    @Body() dto: CreateRefundDto,
  ): Promise<RefundDto> {
    return this.refunds.create(merchantId, dto);
  }
}
