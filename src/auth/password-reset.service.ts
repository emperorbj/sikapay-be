import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { html, Mailer } from '@nestjs/mail';
import { hours } from '@nestjs/throttler';
import { argon2id, hash } from 'argon2';
import { PrismaService } from '../prisma/prisma.service.js';
import { createLinkToken, hashLinkToken } from './link-token.js';

@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: Mailer,
    private readonly config: ConfigService,
  ) {}

  // Runs after the response is sent, so errors are logged instead of thrown.
  async sendLink(email: string): Promise<void> {
    try {
      const user = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true, name: true },
      });
      if (!user) return;

      const token = createLinkToken();
      const url = new URL('/reset-password', this.config.getOrThrow('APP_URL'));
      url.searchParams.set('token', token);

      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: hashLinkToken(token),
          passwordResetExpiresAt: new Date(Date.now() + hours(1)),
        },
      });
      await this.mailer.send({
        to: { name: user.name, address: email },
        subject: 'Reset your password',
        html: html`
          <p>Hi ${user.name},</p>
          <p>We received a request to reset your Sikapay password.</p>
          <p><a href="${url.href}">Choose a new password</a></p>
          <p>
            This link lasts 1 hour. If you didn't ask for this, you can ignore
            this email. Your password has not changed.
          </p>
        `,
      });
    } catch (error) {
      this.logger.error(
        'Could not send a password reset email',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async reset(token: string, password: string): Promise<void> {
    const passwordHash = await hash(password, { type: argon2id });

    // One statement checks and clears the token, so it works only once.
    const { count } = await this.prisma.user.updateMany({
      where: {
        passwordResetTokenHash: hashLinkToken(token),
        passwordResetExpiresAt: { gt: new Date() },
      },
      data: {
        passwordHash,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
        tokenVersion: { increment: 1 }, // logs the user out everywhere
      },
    });

    if (count === 0) {
      throw new BadRequestException(
        'This password reset link is invalid or has expired',
      );
    }
  }
}
