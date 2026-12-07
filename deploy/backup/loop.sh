#!/usr/bin/env bash
# Planificateur des sauvegardes (conteneur « backup ») : une sauvegarde chaque nuit à BACKUP_HOUR_UTC.
set -uo pipefail
HOUR="${BACKUP_HOUR_UTC:-2}"
echo "Sauvegardes planifiées chaque jour à ${HOUR}:00 UTC (heure de Dakar)."
while true; do
  now=$(date -u +%s)
  next=$(date -u -d "today ${HOUR}:00" +%s)
  [ "$next" -gt "$now" ] || next=$(date -u -d "tomorrow ${HOUR}:00" +%s)
  sleep $(( next - now ))
  bash /scripts/backup.sh || echo "[sauvegarde] ÉCHEC — voir ci-dessus" >&2
done
