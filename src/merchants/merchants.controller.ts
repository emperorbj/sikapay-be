import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { RegisteredMerchantDto } from '../auth/dto/register-response.dto.js';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { MerchantsService } from './merchants.service.js';

@ApiTags('Merchant')
@Controller('v1/merchant')
export class MerchantsController {
  constructor(private readonly merchants: MerchantsService) {}

  @Can.Anyone()
  @Get()
  @ApiBearerAuth()
  @ApiBearerAuth('api-key')
  @ApiOperation({
    summary: 'Get your business details',
    description:
      'Accepts a secret API key or a login token. Use it to check that a key works.',
  })
  @ApiOkResponse({ description: 'Your business', type: RegisteredMerchantDto })
  @ApiUnauthorizedResponse({
    description: 'The key or token is missing, invalid, revoked or expired',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 100 requests from one IP address in a minute',
    type: ErrorResponseDto,
  })
  get(
    @CurrentUser('merchantId') merchantId: string,
  ): Promise<RegisteredMerchantDto> {
    return this.merchants.get(merchantId);
  }
}
