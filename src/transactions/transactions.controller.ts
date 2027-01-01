import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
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
  TransactionDto,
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
  @ApiOperation({
    summary: 'Start a payment',
    description:
      'Creates a PENDING transaction and returns the link where the customer pays. Requires a secret API key; login tokens are refused.',
  })
  @ApiCreatedResponse({
    description: 'Payment started',
    type: InitializedTransactionDto,
  })
  @ApiBadRequestResponse({
    description: 'A field is missing, invalid or not allowed',
    type: ValidationErrorResponseDto,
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
      'Returns the current state of a payment. Check that status is SUCCESS and the amount is right before delivering anything. Accepts a secret API key or a login token.',
  })
  @ApiParam({
    name: 'reference',
    description: 'The reference returned when the payment was started',
    example: 'txn_0123456789abcdef01234567',
  })
  @ApiOkResponse({ description: 'The payment', type: TransactionDto })
  @ApiNotFoundResponse({
    description: 'No payment with this reference belongs to your business',
    type: ErrorResponseDto,
  })
  verify(
    @CurrentUser('merchantId') merchantId: string,
    @Param('reference') reference: string,
  ): Promise<TransactionDto> {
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
