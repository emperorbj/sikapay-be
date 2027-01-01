import { createHash, randomBytes } from 'node:crypto';
import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ApiKeyDto, CreatedApiKeyDto } from './dto/api-key-response.dto.js';

const SAFE_FIELDS = {
  id: true,
  name: true,
  publicKey: true,
  secretKeyLast4: true,
  lastUsedAt: true,
  revokedAt: true,
  createdAt: true,
} satisfies Prisma.ApiKeySelect;

const randomKey = (prefix: string): string =>
  `${prefix}_${randomBytes(24).toString('hex')}`;

const hashSecretKey = (secretKey: string): string =>
  createHash('sha256').update(secretKey).digest('hex');

@Injectable()
export class ApiKeysService {
  constructor(private readonly prisma: PrismaService) {}

  create(merchantId: string, name: string): Promise<CreatedApiKeyDto> {
    return this.issue(this.prisma, merchantId, name);
  }

  list(merchantId: string): Promise<ApiKeyDto[]> {
    return this.prisma.apiKey.findMany({
      where: { merchantId },
      select: SAFE_FIELDS,
      orderBy: { createdAt: 'desc' },
    });
  }

  rotate(merchantId: string, id: string): Promise<CreatedApiKeyDto> {
    return this.prisma.$transaction(async (tx) => {
      const [revoked] = await tx.apiKey.updateManyAndReturn({
        where: { id, merchantId, revokedAt: null },
        data: { revokedAt: new Date() },
        select: { name: true },
      });
      if (!revoked) throw new NotFoundException('Active API key not found');

      return this.issue(tx, merchantId, revoked.name);
    });
  }

  async revoke(merchantId: string, id: string): Promise<void> {
    const { count } = await this.prisma.apiKey.updateMany({
      where: { id, merchantId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new NotFoundException('Active API key not found');
  }

  private async issue(
    db: Prisma.TransactionClient,
    merchantId: string,
    name: string,
  ): Promise<CreatedApiKeyDto> {
    const secretKey = randomKey('sk_test');
    const apiKey = await db.apiKey.create({
      data: {
        merchantId,
        name,
        publicKey: randomKey('pk_test'),
        secretKeyHash: hashSecretKey(secretKey),
        secretKeyLast4: secretKey.slice(-4),
      },
      select: SAFE_FIELDS,
    });

    return { ...apiKey, secretKey };
  }
}
