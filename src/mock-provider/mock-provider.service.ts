import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { TransactionsService } from '../transactions/transactions.service.js';
import { CheckoutDto, CompletePaymentDto } from './dto/checkout.dto.js';
import { recordAtProvider } from './provider-records.js';

@Injectable()
export class MockProviderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly transactions: TransactionsService,
  ) {}

  async getCheckout(reference: string): Promise<CheckoutDto> {
    // Anyone with the link can see this, so select only what a customer needs.
    const payment = await this.prisma.transaction.findUnique({
      where: { reference },
      select: {
        reference: true,
        amount: true,
        currency: true,
        status: true,
        merchant: { select: { businessName: true } },
      },
    });
    if (!payment) throw new NotFoundException('Payment not found');

    const { merchant, ...details } = payment;
    return { ...details, businessName: merchant.businessName };
  }

  async complete(
    reference: string,
    { outcome }: CompletePaymentDto,
  ): Promise<CheckoutDto> {
    await this.prisma.$transaction(async (tx) => {
      const payment = await tx.transaction.findUnique({
        where: { reference },
        select: { id: true, merchantId: true, amount: true },
      });
      if (!payment) throw new NotFoundException('Payment not found');

      await this.transactions.changeStatus(tx, payment.id, outcome);
      if (outcome === 'SUCCESS') {
        const { merchantId, amount } = payment;
        await recordAtProvider(tx, {
          merchantId,
          reference,
          type: 'PAYMENT',
          amount,
        });
      }
    });

    return this.getCheckout(reference);
  }
}
