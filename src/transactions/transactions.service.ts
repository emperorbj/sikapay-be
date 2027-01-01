import { randomBytes } from 'node:crypto';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, TransactionStatus } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { InitializeTransactionDto } from './dto/initialize-transaction.dto.js';
import { ListTransactionsDto } from './dto/list-transactions.dto.js';
import {
  InitializedTransactionDto,
  TransactionDetailsDto,
  TransactionPageDto,
} from './dto/transaction-response.dto.js';
import { canChangeStatus } from './transaction-status.js';

const PUBLIC_FIELDS = {
  id: true,
  reference: true,
  amount: true,
  currency: true,
  status: true,
  customerEmail: true,
  metadata: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TransactionSelect;

@Injectable()
export class TransactionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async initialize(
    merchantId: string,
    dto: InitializeTransactionDto,
  ): Promise<InitializedTransactionDto> {
    const { reference } = await this.prisma.transaction.create({
      data: {
        merchantId,
        reference: `txn_${randomBytes(12).toString('hex')}`,
        amount: dto.amount,
        customerEmail: dto.customerEmail,
        metadata: dto.metadata as Prisma.InputJsonObject | undefined,
      },
      select: { reference: true },
    });
    const checkoutUrl = new URL(
      `/checkout/${reference}`,
      this.config.getOrThrow('APP_URL'),
    );

    return { reference, checkoutUrl: checkoutUrl.href };
  }

  async verify(
    merchantId: string,
    reference: string,
  ): Promise<TransactionDetailsDto> {
    const transaction = await this.prisma.transaction.findUnique({
      where: { reference, merchantId },
      select: {
        ...PUBLIC_FIELDS,
        statusChanges: {
          select: { from: true, to: true, createdAt: true },
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!transaction) throw new NotFoundException('Transaction not found');

    return transaction;
  }

  // Needs a database transaction (tx), so the status and its history are
  // saved together or not at all.
  async changeStatus(
    tx: Prisma.TransactionClient,
    id: string,
    to: TransactionStatus,
  ): Promise<void> {
    const { status: from } = await tx.transaction.findUniqueOrThrow({
      where: { id },
      select: { status: true },
    });
    if (!canChangeStatus(from, to)) {
      throw new ConflictException(`A ${from} payment cannot become ${to}`);
    }

    // Matches nothing if another request changed the status after we read it.
    const { count } = await tx.transaction.updateMany({
      where: { id, status: from },
      data: { status: to },
    });
    if (count === 0) {
      throw new ConflictException('The payment status has just changed');
    }

    await tx.transactionStatusChange.create({
      data: { transactionId: id, from, to },
    });
  }

  async list(
    merchantId: string,
    { status, limit, cursor }: ListTransactionsDto,
  ): Promise<TransactionPageDto> {
    // IDs are in time order, so sorting by ID gives newest first.
    const rows = await this.prisma.transaction.findMany({
      where: { merchantId, status, id: { lt: cursor } },
      select: PUBLIC_FIELDS,
      orderBy: { id: 'desc' },
      take: limit + 1, // one extra row tells us if there is another page
    });
    const data = rows.slice(0, limit);

    return {
      data,
      nextCursor: rows.length > limit ? data[data.length - 1].id : null,
    };
  }
}
