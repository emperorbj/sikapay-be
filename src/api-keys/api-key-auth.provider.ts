import {
  AuthenticationError,
  AuthenticationProvider,
  AuthenticationRegistry,
  type AuthenticationResult,
} from '@nestjs/authentication';
import { type ExecutionContext, Injectable } from '@nestjs/common';
import type { ApiKeyCaller } from '../auth/dto/current-user.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashSecretKey, SECRET_KEY_PREFIX } from './secret-key.js';

const SECRET_KEY_HEADER = new RegExp(
  `^Bearer (${SECRET_KEY_PREFIX}_\\S+)$`,
  'i',
);
const LAST_USED_INTERVAL_MS = 60_000;

@Injectable()
export class ApiKeyAuthProvider extends AuthenticationProvider<ApiKeyCaller> {
  constructor(
    private readonly prisma: PrismaService,
    registry: AuthenticationRegistry,
  ) {
    super();
    // Runs before JwtAuthProvider, which would reject an API key as a bad token.
    registry.registerProvider(this, { order: -1 });
  }

  async authenticate(
    context: ExecutionContext,
  ): Promise<AuthenticationResult<ApiKeyCaller> | null> {
    const header = this.header(context, 'authorization');
    const secretKey = header?.match(SECRET_KEY_HEADER)?.[1];
    if (!secretKey) return null;

    const apiKey = await this.prisma.apiKey.findUnique({
      where: { secretKeyHash: hashSecretKey(secretKey) },
      select: { id: true, merchantId: true, lastUsedAt: true, revokedAt: true },
    });
    if (!apiKey || apiKey.revokedAt) {
      throw new AuthenticationError('Invalid or revoked API key', {
        challenge: 'Bearer',
      });
    }

    await this.recordUse(apiKey.id, apiKey.lastUsedAt);
    return { user: { apiKeyId: apiKey.id, merchantId: apiKey.merchantId } };
  }

  // Saved at most once a minute, so busy keys don't cause a write per request.
  private async recordUse(id: string, lastUsedAt: Date | null): Promise<void> {
    const now = Date.now();
    if (lastUsedAt && now - lastUsedAt.getTime() < LAST_USED_INTERVAL_MS) {
      return;
    }

    await this.prisma.apiKey.update({
      where: { id },
      data: { lastUsedAt: new Date(now) },
    });
  }
}
