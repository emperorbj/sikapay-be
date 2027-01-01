import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { Idempotent } from '@nestjs/idempotency';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import { ApiKeyAuthProvider } from '../api-keys/api-key-auth.provider.js';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { InitializeTransactionDto } from './dto/initialize-transaction.dto.js';
import { ListTransactionsDto } from './dto/list-transactions.dto.js';
import {
  InitializedTransactionDto,
  TransactionDetailsDto,
  TransactionPageDto,
} from './dto/transaction-response.dto.js';
import { TransactionsService } from './transactions.service.js';

@ApiTags('Transactions')
@ApiBearerAuth('api-key')
@ApiUnauthorizedResponse({
  description: 'The key or token is missing, invalid, revoked or expired',
  type: ErrorResponseDto,
})
@ApiTooManyRequestsResponse({
  description: 'More than 600 requests from one IP address in a minute',
  type: ErrorResponseDto,
})
@Can.Anyone()
@Throttle({ default: { limit: 600, ttl: minutes(1) } })
@Controller('v1/transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Authenticate({ providers: [ApiKeyAuthProvider] })
  @Post('initialize')
  // Remembers only successful requests, so a rejected one can be corrected.
  @Idempotent({ required: true, storeIf: (status) => status < 400 })
  @ApiOperation({
    summary: 'Start a payment',
    description:
      'Creates a PENDING transaction and returns the link where the customer pays. Requires a secret API key; login tokens are refused. If you get no reply, send the same request with the same Idempotency-Key: you get the original response, not a second payment.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    description:
      'A unique value for each new payment, such as a UUID. 1 to 255 printable ASCII characters. Remembered for 24 hours',
    required: true,
    schema: { type: 'string', minLength: 1, maxLength: 255 },
    example: '3f0c8a52-6d0e-4b57-9f43-1f2f6f0f8a11',
  })
  @ApiCreatedResponse({
    description: 'Payment started, or the original response to a repeat',
    type: InitializedTransactionDto,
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
  @ApiConflictResponse({
    description:
      'The first request with this key is still running. Wait for the seconds in the Retry-After header, then try again',
    type: ErrorResponseDto,
  })
  @ApiUnprocessableEntityResponse({
    description: 'This key was already used with different details',
    type: ErrorResponseDto,
  })
  initialize(
    @CurrentUser('merchantId') merchantId: string,
    @Body() dto: InitializeTransactionDto,
  ): Promise<InitializedTransactionDto> {
    return this.transactions.initialize(merchantId, dto);
  }

  @Get('verify/:reference')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Verify a payment',
    description:
      'Returns the current state of a payment and its status history. Check that status is SUCCESS and the amount is right before delivering anything. Accepts a secret API key or a login token.',
  })
  @ApiParam({
    name: 'reference',
    description: 'The reference returned when the payment was started',
    example: 'txn_0123456789abcdef01234567',
  })
  @ApiOkResponse({ description: 'The payment', type: TransactionDetailsDto })
  @ApiNotFoundResponse({
    description: 'No payment with this reference belongs to your business',
    type: ErrorResponseDto,
  })
  verify(
    @CurrentUser('merchantId') merchantId: string,
    @Param('reference') reference: string,
  ): Promise<TransactionDetailsDto> {
    return this.transactions.verify(merchantId, reference);
  }

  @Get()
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'List payments',
    description:
      'Newest first, one page at a time. Accepts a secret API key or a login token.',
  })
  @ApiOkResponse({ description: 'One page', type: TransactionPageDto })
  @ApiBadRequestResponse({
    description: 'A query parameter is invalid or not allowed',
    type: ValidationErrorResponseDto,
  })
  list(
    @CurrentUser('merchantId') merchantId: string,
    @Query() query: ListTransactionsDto,
  ): Promise<TransactionPageDto> {
    return this.transactions.list(merchantId, query);
  }
}
