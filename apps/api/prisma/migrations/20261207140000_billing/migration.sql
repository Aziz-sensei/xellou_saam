-- Lot 8 : paiements rattachés à la ferme et au payeur, jours achetés figés au moment du paiement,
-- remboursement ; SIM coupée par l'abonnement (J+10) distinguée d'une coupure manuelle.
ALTER TABLE "payments" ADD COLUMN "farm_id" UUID;
ALTER TABLE "payments" ADD COLUMN "user_id" UUID;
ALTER TABLE "payments" ADD COLUMN "days" INTEGER;
ALTER TABLE "payments" ADD COLUMN "failure_reason" TEXT;
ALTER TABLE "payments" ADD COLUMN "refunded_at" TIMESTAMPTZ(3);
UPDATE "payments" p SET "farm_id" = s."farm_id" FROM "subscriptions" s WHERE p."subscription_id" = s."id";
CREATE INDEX "payments_farm_id_created_at_idx" ON "payments"("farm_id", "created_at");
ALTER TABLE "payments" ADD CONSTRAINT "payments_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "devices" ADD COLUMN "sim_billing_suspended" BOOLEAN NOT NULL DEFAULT false;
