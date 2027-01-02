import { PrismaService } from './../src/prisma/prisma.service.js';

// The database refuses to delete ledger entries, so tests must switch that
// protection off, for this one transaction only. It needs a superuser, which
// the app must not be in production.
export const deleteLedgerEntries = (
  prisma: PrismaService,
  merchantIds: string[],
) =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL session_replication_role = replica`;
    await tx.ledgerEntry.deleteMany({
      where: { merchantId: { in: merchantIds } },
    });
  });
