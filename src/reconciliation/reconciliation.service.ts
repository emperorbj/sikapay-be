import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { days, hours } from '@nestjs/throttler';
import { PageQueryDto } from '../common/dto/page-query.dto.js';
import type { ReconciliationResult } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { compare, type PaymentTotals } from './compare.js';
import { ReconciliationReportPageDto } from './dto/reconciliation-report.dto.js';

const DAYS_TO_CHECK = 7;
const MAX_PROBLEMS = 100;
const NIGERIA_OFFSET = hours(1); // UTC+1 all year

const toDay = (date: Date): string => date.toISOString().slice(0, 10);

interface Payment extends PaymentTotals {
  reference: string;
}

interface PaymentResult extends Payment {
  result: ReconciliationResult;
}

@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(private readonly prisma: PrismaService) {}

  // Also fills in earlier days that were missed, such as while the app was off.
  @Cron(CronExpression.EVERY_DAY_AT_1AM, {
    timeZone: 'Africa/Lagos',
    waitForCompletion: true,
  })
  async reconcileRecentDays(): Promise<void> {
    const now = Date.now() + NIGERIA_OFFSET;
    for (let daysAgo = DAYS_TO_CHECK; daysAgo >= 1; daysAgo--) {
      const day = toDay(new Date(now - days(daysAgo)));
      try {
        await this.reconcile(day);
      } catch (error) {
        this.logger.error(
          `Could not reconcile ${day}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  // Only reports differences. It never changes payments or the ledger.
  async reconcile(day: string): Promise<void> {
    const byMerchant = new Map<string, PaymentResult[]>();
    for (const { merchantId, ...payment } of await this.findPayments(day)) {
      const results = byMerchant.get(merchantId) ?? [];
      results.push({ ...payment, result: compare(payment) });
      byMerchant.set(merchantId, results);
    }

    for (const [merchantId, results] of byMerchant) {
      const count = (result: ReconciliationResult) =>
        results.filter((payment) => payment.result === result).length;
      const problems = results.filter(({ result }) => result !== 'MATCHED');

      const isNew = await this.prisma.$transaction(async (tx) => {
        // Creates nothing if this merchant already has a report for the day.
        const [report] = await tx.reconciliationReport.createManyAndReturn({
          data: {
            merchantId,
            date: new Date(day),
            matched: count('MATCHED'),
            unmatched: count('UNMATCHED'),
            amountMismatch: count('AMOUNT_MISMATCH'),
          },
          skipDuplicates: true,
          select: { id: true },
        });
        if (!report) return false;

        await tx.reconciliationProblem.createMany({
          data: problems.map((problem) => ({
            reportId: report.id,
            ...problem,
          })),
        });
        return true;
      });
      if (isNew && problems.length > 0) {
        this.logger.warn(
          `${problems.length} payments of merchant ${merchantId} did not match on ${day}`,
        );
      }
    }
  }

  async list(
    merchantId: string,
    { limit, cursor }: PageQueryDto,
  ): Promise<ReconciliationReportPageDto> {
    // IDs are in time order, so sorting by ID gives newest first.
    const rows = await this.prisma.reconciliationReport.findMany({
      where: { merchantId, id: { lt: cursor } },
      select: {
        id: true,
        date: true,
        matched: true,
        unmatched: true,
        amountMismatch: true,
        createdAt: true,
        problems: {
          omit: { id: true, reportId: true },
          orderBy: { id: 'asc' },
          take: MAX_PROBLEMS,
        },
      },
      orderBy: { id: 'desc' },
      take: limit + 1, // one extra row tells us if there is another page
    });
    const data = rows
      .slice(0, limit)
      .map((report) => ({ ...report, date: toDay(report.date) }));

    return {
      data,
      nextCursor: rows.length > limit ? data[data.length - 1].id : null,
    };
  }

  // Puts all three sources in one list, then adds up each payment's amounts.
  // One query sees one moment in time, so a payment can't be half recorded.
  private findPayments(
    day: string,
  ): Promise<(Payment & { merchantId: string })[]> {
    const start = new Date(Date.parse(day) - NIGERIA_OFFSET);
    const end = new Date(start.getTime() + days(1));

    return this.prisma.$queryRaw<(Payment & { merchantId: string })[]>`
      WITH movements AS (
        SELECT 'ours' AS source, t.merchant_id, t.reference,
          t.amount AS paid, 0 AS refunded, c.created_at
        FROM transactions t
        JOIN transaction_status_changes c
          ON c.transaction_id = t.id AND c."to" = 'SUCCESS'
        UNION ALL
        SELECT 'ours', t.merchant_id, t.reference, 0, r.amount, r.created_at
        FROM refunds r
        JOIN transactions t ON t.id = r.transaction_id
        UNION ALL
        SELECT 'provider', merchant_id, reference,
          CASE type WHEN 'PAYMENT' THEN amount ELSE 0 END,
          CASE type WHEN 'REFUND' THEN amount ELSE 0 END,
          created_at
        FROM provider_records
        UNION ALL
        SELECT 'ledger', l.merchant_id, t.reference,
          CASE l.direction WHEN 'DEBIT' THEN l.amount ELSE 0 END,
          CASE l.direction WHEN 'CREDIT' THEN l.amount ELSE 0 END,
          l.created_at
        FROM ledger_entries l
        JOIN transactions t ON t.id = l.transaction_id
        WHERE l.account = 'PROVIDER_CLEARING'
      )
      SELECT
        merchant_id AS "merchantId",
        reference,
        coalesce(sum(paid) FILTER (WHERE source = 'ours'), 0)::int AS "ourPaid",
        coalesce(sum(paid) FILTER (WHERE source = 'provider'), 0)::int AS "providerPaid",
        coalesce(sum(paid) FILTER (WHERE source = 'ledger'), 0)::int AS "ledgerPaid",
        coalesce(sum(refunded) FILTER (WHERE source = 'ours'), 0)::int AS "ourRefunded",
        coalesce(sum(refunded) FILTER (WHERE source = 'provider'), 0)::int AS "providerRefunded",
        coalesce(sum(refunded) FILTER (WHERE source = 'ledger'), 0)::int AS "ledgerRefunded"
      FROM movements
      GROUP BY merchant_id, reference
      HAVING bool_or(created_at >= ${start} AND created_at < ${end})`;
  }
}
