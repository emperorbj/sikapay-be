import { Public } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { CheckoutDto, CompletePaymentDto } from './dto/checkout.dto.js';
import { MockProviderService } from './mock-provider.service.js';

@ApiTags('Mock provider')
@ApiParam({
  name: 'reference',
  description: 'The reference at the end of the checkout link',
  example: 'txn_0123456789abcdef01234567',
})
@ApiNotFoundResponse({
  description: 'No payment has this reference',
  type: ErrorResponseDto,
})
@ApiTooManyRequestsResponse({
  description: 'More than 100 requests from one IP address in a minute',
  type: ErrorResponseDto,
})
@Public()
@Controller('v1/mock-provider/payments/:reference')
export class MockProviderController {
  constructor(private readonly mockProvider: MockProviderService) {}

  @Get()
  @ApiOperation({
    summary: 'Show a payment to the customer',
    description:
      'What the checkout page displays. Public: no authentication needed. Only available when MOCK_PROVIDER_ENABLED is true.',
  })
  @ApiOkResponse({ description: 'The payment', type: CheckoutDto })
  getCheckout(@Param('reference') reference: string): Promise<CheckoutDto> {
    return this.mockProvider.getCheckout(reference);
  }

  @Post('complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Choose how a pretend payment ends',
    description:
      'Moves a PENDING payment to the chosen outcome. No real money moves. Public: no authentication needed. Only available when MOCK_PROVIDER_ENABLED is true.',
  })
  @ApiOkResponse({
    description: 'The payment with its new status',
    type: CheckoutDto,
  })
  @ApiBadRequestResponse({
    description: 'The outcome is missing or invalid, or a field is not allowed',
    type: ValidationErrorResponseDto,
  })
  @ApiConflictResponse({
    description: 'The payment already has an outcome',
    type: ErrorResponseDto,
  })
  complete(
    @Param('reference') reference: string,
    @Body() dto: CompletePaymentDto,
  ): Promise<CheckoutDto> {
    return this.mockProvider.complete(reference, dto);
  }
}
