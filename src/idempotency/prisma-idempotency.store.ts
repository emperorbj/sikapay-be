import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  IdempotencyStorage,
  type IdempotencyAcquireResult,
  type IdempotencyStore,
  type IdempotencyStoredPayload,
} from '@nestjs/idempotency';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const hashKey = (key: string): string =>
  createHash('sha256').update(key).digest('hex');

// Finds the lock only while this request still holds it.
const heldBy = (key: string, owner: string) => ({
  keyHash: hashKey(key),
  owner,
  expiresAt: { gt: new Date() },
});

const fromNow = (milliseconds: number): Date =>
  new Date(Date.now() + milliseconds);

// Keeps idempotency keys in Postgres. The package decides what to do with them.
@Injectable()
export class PrismaIdempotencyStore implements IdempotencyStore {
  constructor(
    private readonly prisma: PrismaService,
    storage: IdempotencyStorage,
  ) {
    storage.registerSource(this);
  }

  async acquire(
    key: string,
    owner: string,
    fingerprint: string,
    lockTtl: number,
  ): Promise<IdempotencyAcquireResult> {
    const keyHash = hashKey(key);

    // Tries again only if the record disappears between these queries.
    for (let attempt = 0; attempt < 5; attempt++) {
      const now = new Date();
      const lock = { fingerprint, owner, expiresAt: fromNow(lockTtl) };

      // The primary key lets only one request create the record.
      const created = await this.prisma.idempotencyKey.createMany({
        data: { keyHash, key, ...lock },
        skipDuplicates: true,
      });
      if (created.count === 1) return { state: 'acquired' };

      const takenOver = await this.prisma.idempotencyKey.updateMany({
        where: { keyHash, expiresAt: { lte: now } },
        data: { ...lock, response: Prisma.DbNull },
      });
      if (takenOver.count === 1) return { state: 'acquired' };

      const record = await this.prisma.idempotencyKey.findUnique({
        where: { keyHash, expiresAt: { gt: now } },
      });
      if (record) {
        return record.response === null
          ? { state: 'in-flight', fingerprint: record.fingerprint }
          : {
              state: 'completed',
              fingerprint: record.fingerprint,
              response: record.response as unknown as IdempotencyStoredPayload,
            };
      }
    }

    throw new Error('The idempotency record kept changing');
  }

  async complete(
    key: string,
    owner: string,
    response: IdempotencyStoredPayload,
    ttl: number,
  ): Promise<boolean> {
    const { count } = await this.prisma.idempotencyKey.updateMany({
      where: heldBy(key, owner),
      data: {
        owner: null,
        response: response as unknown as Prisma.InputJsonObject,
        expiresAt: fromNow(ttl),
      },
    });
    return count === 1;
  }

  async release(key: string, owner: string): Promise<boolean> {
    const { count } = await this.prisma.idempotencyKey.deleteMany({
      where: heldBy(key, owner),
    });
    return count === 1;
  }

  async extend(key: string, owner: string, lockTtl: number): Promise<boolean> {
    const { count } = await this.prisma.idempotencyKey.updateMany({
      where: heldBy(key, owner),
      data: { expiresAt: fromNow(lockTtl) },
    });
    return count === 1;
  }

  // Expired keys are already ignored. This only stops the table from growing.
  @Cron(CronExpression.EVERY_HOUR, { waitForCompletion: true })
  async deleteExpired(): Promise<void> {
    await this.prisma.idempotencyKey.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
  }
}
