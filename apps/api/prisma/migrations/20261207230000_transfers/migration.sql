-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('pending', 'completed', 'cancelled', 'declined', 'expired');

-- DropIndex
DROP INDEX "ownership_transfers_animal_id_idx";

-- AlterTable
ALTER TABLE "animals" ADD COLUMN     "passport_code" TEXT NOT NULL DEFAULT upper(substr(md5(random()::text || clock_timestamp()::text), 1, 12));

-- AlterTable
ALTER TABLE "ownership_transfers" ADD COLUMN     "closed_at" TIMESTAMPTZ(3),
ADD COLUMN     "completed_at" TIMESTAMPTZ(3),
ADD COLUMN     "expires_at" TIMESTAMPTZ(3),
ADD COLUMN     "fee_fcfa" INTEGER,
ADD COLUMN     "from_farm_id" UUID,
ADD COLUMN     "status" "TransferStatus" NOT NULL DEFAULT 'completed',
ADD COLUMN     "to_farm_id" UUID;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "transfer_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "animals_passport_code_key" ON "animals"("passport_code");

-- CreateIndex
CREATE INDEX "ownership_transfers_animal_id_status_idx" ON "ownership_transfers"("animal_id", "status");

-- CreateIndex
CREATE INDEX "ownership_transfers_to_user_id_status_idx" ON "ownership_transfers"("to_user_id", "status");

-- CreateIndex
CREATE INDEX "payments_transfer_id_idx" ON "payments"("transfer_id");

-- AddForeignKey
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_from_farm_id_fkey" FOREIGN KEY ("from_farm_id") REFERENCES "farms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ownership_transfers" ADD CONSTRAINT "ownership_transfers_to_farm_id_fkey" FOREIGN KEY ("to_farm_id") REFERENCES "farms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "ownership_transfers"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Lot 11 : les transferts déjà inscrits sont des transferts aboutis.
UPDATE "ownership_transfers" SET "completed_at" = "at" WHERE "status" = 'completed' AND "completed_at" IS NULL;
