import { Injectable } from '@nestjs/common';
import { RegisteredMerchantDto } from '../auth/dto/register-response.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class MerchantsService {
  constructor(private readonly prisma: PrismaService) {}

  get(merchantId: string): Promise<RegisteredMerchantDto> {
    return this.prisma.merchant.findUniqueOrThrow({
      where: { id: merchantId },
      select: { id: true, businessName: true, createdAt: true },
    });
  }
}
