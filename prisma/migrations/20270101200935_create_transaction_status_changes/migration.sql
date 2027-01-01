-- CreateTable
CREATE TABLE "transaction_status_changes" (
    "id" UUID NOT NULL,
    "transaction_id" UUID NOT NULL,
    "from" "transaction_status" NOT NULL,
    "to" "transaction_status" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_status_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transaction_status_changes_transaction_id_id_idx" ON "transaction_status_changes"("transaction_id", "id");

-- AddForeignKey
ALTER TABLE "transaction_status_changes" ADD CONSTRAINT "transaction_status_changes_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

