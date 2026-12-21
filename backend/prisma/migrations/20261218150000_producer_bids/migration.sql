-- AlterEnum
ALTER TYPE "RfqStatus" ADD VALUE 'PENDING_BIDS' BEFORE 'QUOTED';
ALTER TYPE "RfqStatus" ADD VALUE 'SENT_TO_PRODUCER' BEFORE 'QUOTED';

-- CreateEnum
CREATE TYPE "ProducerBidStatus" AS ENUM ('OPEN', 'SELECTED', 'NOT_SELECTED');

-- AlterTable
ALTER TABLE "rfqs"
  ADD COLUMN "bids_access_token_hash" TEXT,
  ADD COLUMN "bids_access_token_created_at" TIMESTAMP(3),
  ADD COLUMN "checkout_completed_at" TIMESTAMP(3),
  ADD COLUMN "payment_reference" TEXT;

-- CreateTable
CREATE TABLE "producer_bids" (
    "id" TEXT NOT NULL,
    "rfq_id" TEXT NOT NULL,
    "producer_label" TEXT NOT NULL,
    "total_price" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "lead_time_days" INTEGER NOT NULL,
    "note" TEXT,
    "status" "ProducerBidStatus" NOT NULL DEFAULT 'OPEN',
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "producer_bids_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "rfqs_bids_access_token_hash_key" ON "rfqs"("bids_access_token_hash");

-- CreateIndex
CREATE INDEX "producer_bids_rfq_id_idx" ON "producer_bids"("rfq_id");

-- CreateIndex
CREATE UNIQUE INDEX "producer_bids_rfq_id_producer_label_key" ON "producer_bids"("rfq_id", "producer_label");

-- AddForeignKey
ALTER TABLE "producer_bids" ADD CONSTRAINT "producer_bids_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
