-- Lot 9 : paramètres réglables par l'équipe (A10). Une ligne par réglage modifié ;
-- absent = valeur par défaut du cahier des charges (packages/shared, rules/settings.ts).
CREATE TABLE "settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" UUID,
    CONSTRAINT "settings_pkey" PRIMARY KEY ("key")
);
ALTER TABLE "settings" ADD CONSTRAINT "settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
