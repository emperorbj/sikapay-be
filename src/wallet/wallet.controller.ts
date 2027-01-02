import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import { WalletDto, WalletEntryPageDto } from './dto/wallet-response.dto.js';
import { WalletService } from './wallet.service.js';

@ApiTags('Wallet')
@ApiBearerAuth('api-key')
@ApiBearerAuth()
@ApiUnauthorizedResponse({
  description: 'The key or token is missing, invalid, revoked or expired',
  type: ErrorResponseDto,
})
@ApiTooManyRequestsResponse({
  description: 'More than 100 requests from one IP address in a minute',
  type: ErrorResponseDto,
})
@Can.Anyone()
@Controller('v1/wallet')
export class WalletController {
  constructor(private readonly wallet: WalletService) {}

  @Get()
  @ApiOperation({
    summary: 'Show your balances',
    description:
      'What Sikapay owes you, after fees. Accepts a secret API key or a login token.',
  })
  @ApiOkResponse({ description: 'Your balances', type: WalletDto })
  getBalances(
    @CurrentUser('merchantId') merchantId: string,
  ): Promise<WalletDto> {
    return this.wallet.getBalances(merchantId);
  }

  @Get('ledger')
  @ApiOperation({
    summary: 'List the entries behind your balances',
    description:
      'Newest first, one page at a time. Accepts a secret API key or a login token.',
  })
  @ApiOkResponse({ description: 'One page', type: WalletEntryPageDto })
  @ApiBadRequestResponse({
    description: 'A query parameter is invalid or not allowed',
    type: ValidationErrorResponseDto,
  })
  listEntries(
    @CurrentUser('merchantId') merchantId: string,
    @Query() query: PageQueryDto,
  ): Promise<WalletEntryPageDto> {
    return this.wallet.listEntries(merchantId, query);
  }
}
