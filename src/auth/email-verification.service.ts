import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { html, Mailer } from '@nestjs/mail';
import { hours } from '@nestjs/throttler';
import { PrismaService } from '../prisma/prisma.service.js';
import { CurrentUserDto } from './dto/current-user.dto.js';

const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: Mailer,
    private readonly config: ConfigService,
  ) {}

  // Returns false instead of throwing, so a mail failure can't fail a registration.
  async sendLink(
    user: Pick<CurrentUserDto, 'id' | 'name' | 'email'>,
  ): Promise<boolean> {
    const token = randomBytes(32).toString('base64url');
    const url = new URL('/verify-email', this.config.getOrThrow('APP_URL'));
    url.searchParams.set('token', token);

    try {
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          emailVerificationTokenHash: hashToken(token),
          emailVerificationExpiresAt: new Date(Date.now() + hours(24)),
        },
      });
      await this.mailer.send({
        to: { name: user.name, address: user.email },
        subject: 'Verify your email address',
        html: html`
          <p>Hi ${user.name},</p>
          <p>Please confirm your email address for Sikapay.</p>
          <p><a href="${url.href}">Verify email address</a></p>
          <p>
            This link lasts 24 hours. If you didn't create an account, you can
            ignore this email.
          </p>
        `,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `Could not send the verification email for user ${user.id}`,
        error instanceof Error ? error.stack : String(error),
      );
      return false;
    }
  }

  async resendLink(user: CurrentUserDto): Promise<void> {
    if (user.emailVerifiedAt) {
      throw new ConflictException('This email is already verified');
    }
    if (!(await this.sendLink(user))) {
      throw new ServiceUnavailableException(
        'The email could not be sent. Please try again later',
      );
    }
  }

  async verify(token: string): Promise<void> {
    // One statement checks and clears the token, so it works only once.
    const { count } = await this.prisma.user.updateMany({
      where: {
        emailVerificationTokenHash: hashToken(token),
        emailVerificationExpiresAt: { gt: new Date() },
      },
      data: {
        emailVerifiedAt: new Date(),
        emailVerificationTokenHash: null,
        emailVerificationExpiresAt: null,
      },
    });

    if (count === 0) {
      throw new BadRequestException(
        'This verification link is invalid or has expired',
      );
    }
  }
}
