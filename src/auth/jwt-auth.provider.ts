import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import { PrismaService } from '../prisma/prisma.service.js';
import { CurrentUserDto } from './dto/current-user.dto.js';

@Injectable()
export class JwtAuthProvider extends JwtBearerProvider<CurrentUserDto> {
  constructor(
    private readonly prisma: PrismaService,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }

  // Runs on every protected request, after the token's signature and expiry pass.
  protected async validate({
    sub,
    tokenVersion,
  }: JwtClaims): Promise<CurrentUserDto | null> {
    if (!sub || typeof tokenVersion !== 'number') return null;

    return this.prisma.user.findUnique({
      // A password reset raises the version, which rejects older tokens.
      where: { id: sub, tokenVersion },
      select: {
        id: true,
        merchantId: true,
        name: true,
        email: true,
        role: true,
        emailVerifiedAt: true,
      },
    });
  }
}
