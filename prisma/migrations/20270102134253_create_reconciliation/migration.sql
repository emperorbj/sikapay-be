-- CreateEnum
CREATE TYPE "provider_record_type" AS ENUM ('PAYMENT', 'REFUND');

-- CreateEnum
CREATE TYPE "reconciliation_result" AS ENUM ('MATCHED', 'UNMATCHED', 'AMOUNT_MISMATCH');

-- CreateTable
CREATE TABLE "provider_records" (
    "id" UUID NOT NULL,
    "merchant_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "type" "provider_record_type" NOT NULL,
    "amount" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_reports" (
    "id" UUID NOT NULL,
    "merchant_id" UUID NOT NULL,
    "date" DATE NOT NULL,
    "matched" INTEGER NOT NULL,
    "unmatched" INTEGER NOT NULL,
    "amount_mismatch" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reconciliation_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_problems" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "reference" TEXT NOT NULL,
    "result" "reconciliation_result" NOT NULL,
    "our_paid" INTEGER NOT NULL,
    "provider_paid" INTEGER NOT NULL,
    "ledger_paid" INTEGER NOT NULL,
    "our_refunded" INTEGER NOT NULL,
    "provider_refunded" INTEGER NOT NULL,
    "ledger_refunded" INTEGER NOT NULL,

    CONSTRAINT "reconciliation_problems_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "provider_records_reference_idx" ON "provider_records"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "reconciliation_reports_merchant_id_date_key" ON "reconciliation_reports"("merchant_id", "date");

-- CreateIndex
CREATE INDEX "reconciliation_problems_report_id_idx" ON "reconciliation_problems"("report_id");

-- AddForeignKey
ALTER TABLE "reconciliation_reports" ADD CONSTRAINT "reconciliation_reports_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_problems" ADD CONSTRAINT "reconciliation_problems_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reconciliation_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Written by hand: gives payments and refunds made before this table existed a
-- provider record, so the first reports don't call them unmatched.
INSERT INTO "provider_records" ("id", "merchant_id", "reference", "type", "amount", "created_at")
SELECT gen_random_uuid(), t."merchant_id", t."reference", 'PAYMENT'::"provider_record_type", t."amount", c."created_at"
FROM "transactions" t
JOIN "transaction_status_changes" c ON c."transaction_id" = t."id" AND c."to" = 'SUCCESS'
UNION ALL
SELECT gen_random_uuid(), t."merchant_id", t."reference", 'REFUND'::"provider_record_type", r."amount", r."created_at"
FROM "refunds" r
JOIN "transactions" t ON t."id" = r."transaction_id";
