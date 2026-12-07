-- Lot 4 : niveau du signal radio (RSSI, dBm) reçu avec chaque mesure, et dernier connu par collier.
ALTER TABLE "devices" ADD COLUMN "rssi" INTEGER;
ALTER TABLE "telemetry" ADD COLUMN "rssi" INTEGER;
