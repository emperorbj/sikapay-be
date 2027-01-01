import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { html, Mailer } from '@nestjs/mail';
import { days } from '@nestjs/throttler';
import { argon2id, hash } from 'argon2';
import { CurrentUserDto } from '../auth/dto/current-user.dto.js';
import { RegisteredUserDto } from '../auth/dto/register-response.dto.js';
import { createLinkToken, hashLinkToken } from '../auth/link-token.js';
import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AcceptInvitationDto } from './dto/accept-invitation.dto.js';
import { CreateInvitationDto } from './dto/create-invitation.dto.js';
import { InvitationDto } from './dto/invitation-response.dto.js';

const SAFE_FIELDS = {
  id: true,
  email: true,
  role: true,
  expiresAt: true,
  createdAt: true,
} satisfies Prisma.InvitationSelect;

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: Mailer,
    private readonly config: ConfigService,
  ) {}

  async create(
    inviter: CurrentUserDto,
    { email, role }: CreateInvitationDto,
  ): Promise<InvitationDto> {
    if (!inviter.emailVerifiedAt) {
      throw new ForbiddenException('Verify your email before inviting others');
    }
    if (role === UserRole.ADMIN && inviter.role !== UserRole.OWNER) {
      throw new ForbiddenException('Only the owner can invite an admin');
    }

    const { merchantId } = inviter;
    const [account, merchant] = await Promise.all([
      this.prisma.user.findUnique({ where: { email }, select: { id: true } }),
      this.prisma.merchant.findUniqueOrThrow({
        where: { id: merchantId },
        select: { businessName: true },
      }),
    ]);
    if (account) {
      throw new ConflictException('This email already has a Sikapay account');
    }

    const token = createLinkToken();
    const data = {
      role,
      tokenHash: hashLinkToken(token),
      expiresAt: new Date(Date.now() + days(7)),
    };
    const invitation = await this.prisma.invitation.upsert({
      where: { merchantId_email: { merchantId, email } },
      create: { merchantId, email, ...data },
      update: data,
      select: SAFE_FIELDS,
    });

    const url = new URL(
      '/accept-invitation',
      this.config.getOrThrow('APP_URL'),
    );
    url.searchParams.set('token', token);
    try {
      await this.mailer.send({
        to: email,
        subject: 'You have been invited to join a team on Sikapay',
        html: html`
          <p>Hi,</p>
          <p>
            ${inviter.name} has invited you to join ${merchant.businessName} on
            Sikapay. Your role will be ${role.toLowerCase()}.
          </p>
          <p><a href="${url.href}">Accept the invitation</a></p>
          <p>
            This link lasts 7 days. If you weren't expecting it, you can ignore
            this email.
          </p>
        `,
      });
    } catch (error) {
      this.logger.error(
        `Could not send the email for invitation ${invitation.id}`,
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableException(
        'The invitation email could not be sent. Please invite them again later',
      );
    }

    return invitation;
  }

  list(merchantId: string): Promise<InvitationDto[]> {
    return this.prisma.invitation.findMany({
      where: { merchantId, expiresAt: { gt: new Date() } },
      select: SAFE_FIELDS,
      orderBy: { createdAt: 'desc' },
    });
  }

  async cancel(merchantId: string, id: string): Promise<void> {
    const { count } = await this.prisma.invitation.deleteMany({
      where: { id, merchantId },
    });
    if (count === 0) throw new NotFoundException('Invitation not found');
  }

  async accept(dto: AcceptInvitationDto): Promise<RegisteredUserDto> {
    const passwordHash = await hash(dto.password, { type: argon2id });

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Deleting the invitation claims it, so it works only once.
        const invitation = await tx.invitation.delete({
          where: {
            tokenHash: hashLinkToken(dto.token),
            expiresAt: { gt: new Date() },
          },
          select: { merchantId: true, email: true, role: true },
        });

        return tx.user.create({
          data: {
            ...invitation,
            name: dto.name,
            passwordHash,
            emailVerifiedAt: new Date(), // the link came from their inbox
          },
          select: { id: true, name: true, email: true, role: true },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        // P2025: nothing to delete. P2002: the email is already taken.
        if (error.code === 'P2025') {
          throw new BadRequestException(
            'This invitation is invalid or has expired',
          );
        }
        if (error.code === 'P2002') {
          throw new ConflictException(
            'An account with this email already exists',
          );
        }
      }
      throw error;
    }
  }
}
