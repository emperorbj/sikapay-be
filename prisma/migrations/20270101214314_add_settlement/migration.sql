-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "settled_at" TIMESTAMPTZ(3);

-- CreateIndex
CREATE INDEX "transactions_status_settled_at_idx" ON "transactions"("status", "settled_at");

