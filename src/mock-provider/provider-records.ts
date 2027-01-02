import { Prisma } from '../generated/prisma/client.js';

// The mock provider's own list of money received and returned. Reconciliation
// compares it with our records, so nothing else may read or change it.
export async function recordAtProvider(
  tx: Prisma.TransactionClient,
  record: Prisma.ProviderRecordCreateInput,
): Promise<void> {
  await tx.providerRecord.create({ data: record });
}
