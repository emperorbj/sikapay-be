import { ConflictException, Injectable } from '@nestjs/common';
import { argon2id, hash } from 'argon2';
import { Prisma, UserRole } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RegisterResponseDto } from './dto/register-response.dto.js';
import { RegisterDto } from './dto/register.dto.js';

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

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
}
