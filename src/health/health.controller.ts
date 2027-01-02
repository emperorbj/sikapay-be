import { Public } from '@nestjs/authentication';
import {
  Controller,
  Get,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { ErrorResponseDto } from '../common/dto/error-response.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { HealthDto } from './dto/health.dto.js';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({
    summary: 'Check that the API and its database are working',
    description: 'For the hosting service. No login needed.',
  })
  @ApiOkResponse({ description: 'Everything works', type: HealthDto })
  @ApiServiceUnavailableResponse({
    description: 'The database cannot be reached',
    type: ErrorResponseDto,
  })
  @ApiTooManyRequestsResponse({
    description: 'More than 100 requests from one IP address in a minute',
    type: ErrorResponseDto,
  })
  async check(): Promise<HealthDto> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch (error) {
      // The details stay in our logs, because anyone can call this endpoint.
      this.logger.error(
        'The database cannot be reached',
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableException('The database cannot be reached');
    }
    return { status: 'ok' };
  }
}
