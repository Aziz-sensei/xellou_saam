-- Lot 7 : tarif indicatif du vétérinaire (A7) et journal des contacts éleveur → vétérinaire (B7, partage de fiche).
ALTER TABLE "vets" ADD COLUMN "fee_fcfa" INTEGER;
ALTER TABLE "vets" ADD COLUMN "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE TYPE "VetContactChannel" AS ENUM ('call', 'whatsapp', 'directions');

CREATE TABLE "vet_contacts" (
    "id" UUID NOT NULL,
    "vet_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "farm_id" UUID,
    "animal_id" UUID,
    "alert_id" UUID,
    "channel" "VetContactChannel" NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "vet_contacts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "vet_contacts_vet_id_at_idx" ON "vet_contacts"("vet_id", "at");
CREATE INDEX "vet_contacts_animal_id_idx" ON "vet_contacts"("animal_id");
ALTER TABLE "vet_contacts" ADD CONSTRAINT "vet_contacts_vet_id_fkey" FOREIGN KEY ("vet_id") REFERENCES "vets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vet_contacts" ADD CONSTRAINT "vet_contacts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "vet_contacts" ADD CONSTRAINT "vet_contacts_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
