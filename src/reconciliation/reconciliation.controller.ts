import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { JwtAuthProvider } from '../auth/jwt-auth.provider.js';
import {
  ErrorResponseDto,
  ValidationErrorResponseDto,
} from '../common/dto/error-response.dto.js';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import { ReconciliationReportPageDto } from './dto/reconciliation-report.dto.js';
import { ReconciliationPolicy } from './reconciliation.policy.js';
import { ReconciliationService } from './reconciliation.service.js';

@ApiTags('Reconciliation')
@ApiBearerAuth()
@Authenticate({ providers: [JwtAuthProvider] })
@Can(ReconciliationPolicy, 'view')
@Controller('v1/reconciliation/reports')
export class ReconciliationController {
  constructor(private readonly reconciliation: ReconciliationService) {}

  @Get()
  @ApiOperation({
    summary: 'List daily reconciliation reports',
    description:
      "Every night at 1am, Nigerian time, we compare the previous day's payments and refunds in our records, the payment provider's records and the ledger. Newest first, one page at a time. Days without successful payments or refunds have no report.",
  })
  @ApiOkResponse({ description: 'One page', type: ReconciliationReportPageDto })
  @ApiBadRequestResponse({
    description: 'A query parameter is invalid or not allowed',
    type: ValidationErrorResponseDto,
  })
  @ApiUnauthorizedResponse({
    description: 'The token is missing, invalid or expired',
    type: ErrorResponseDto,
  })
  @ApiForbiddenResponse({
    description: 'Your role is not OWNER or ADMIN',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 100 requests from one IP address in a minute',
    type: ErrorResponseDto,
  })
  list(
    @CurrentUser('merchantId') merchantId: string,
    @Query() query: PageQueryDto,
  ): Promise<ReconciliationReportPageDto> {
    return this.reconciliation.list(merchantId, query);
  }
}
