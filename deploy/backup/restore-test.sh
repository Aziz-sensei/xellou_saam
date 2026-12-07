#!/usr/bin/env bash
# Essai de restauration (lot 10) : restaure la dernière sauvegarde dans une base jetable et compare
# le nombre de lignes des tables principales avec la base en service. À lancer chaque mois.
set -euo pipefail
DIR="${BACKUP_ROOT:-/backups}"
LATEST="$(ls -1t "$DIR"/daily/xellou-*.dump 2>/dev/null | head -1)"
[ -n "$LATEST" ] || { echo "Aucune sauvegarde dans $DIR/daily" >&2; exit 1; }
TEST_DB=xellou_restore_test

bash "$(dirname "$0")/restore.sh" "$LATEST" "$TEST_DB"

TABLES="users farms animals devices alerts payments audit_log _prisma_migrations"
fail=0
printf '%-20s %10s %10s\n' table sauvegarde service
for t in $TABLES; do
  a=$(psql -d "$TEST_DB" -tAc "SELECT count(*) FROM $t")
  b=$(psql -tAc "SELECT count(*) FROM $t")
  printf '%-20s %10s %10s\n' "$t" "$a" "$b"
  # La base en service a pu grandir depuis la sauvegarde, jamais rétrécir.
  [ "$a" -le "$b" ] || fail=1
  [ "$a" -gt 0 ] || [ "$t" = payments ] || fail=1
done
m=$(psql -d "$TEST_DB" -tAc "SELECT count(*) FROM telemetry")
printf '%-20s %10s\n' telemetry "$m"
psql -d postgres -qc "DROP DATABASE \"$TEST_DB\";"
if [ "$fail" = 0 ]; then echo "Essai de restauration réussi ($(basename "$LATEST"))."; else echo "ÉCHEC de l'essai de restauration." >&2; exit 1; fi
