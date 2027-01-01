import { randomUUID } from 'node:crypto';
import { TokenService } from '@nestjs/authentication';
import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';
import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LoginResponseDto } from './dto/login-response.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterResponseDto } from './dto/register-response.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { EmailVerificationService } from './email-verification.service.js';

@Injectable()
export class AuthService {
  // Checked when the email is unknown, so both failures take about the same time.
  private readonly dummyHash = hash(randomUUID(), { type: argon2id });

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  async register(dto: RegisterDto): Promise<RegisterResponseDto> {
    const passwordHash = await hash(dto.password, { type: argon2id });

    try {
      const { merchant, ...user } = await this.prisma.user.create({
        data: {
          name: dto.name,
          email: dto.email,
          passwordHash,
          role: UserRole.OWNER,
          merchant: { create: { businessName: dto.businessName } },
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          merchant: {
            select: { id: true, businessName: true, createdAt: true },
          },
        },
      });

      await this.emailVerification.sendLink(user);

      return { merchant, user };
    } catch (error) {
      // Email is the only unique field written here.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<LoginResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, passwordHash: true, tokenVersion: true },
    });
    const passwordHash = user?.passwordHash ?? (await this.dummyHash);
    const isValid = await verify(passwordHash, dto.password);

    if (!user || !isValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.tokens.issue(user.id, {
      method: 'password',
      claims: { tokenVersion: user.tokenVersion },
    });
  }
}
