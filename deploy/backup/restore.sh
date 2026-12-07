#!/usr/bin/env bash
# Restaure une sauvegarde dans une base (lot 10). Par défaut dans une NOUVELLE base, jamais par‑dessus
# la base en service : on vérifie d'abord, puis on bascule (docs/07, « Restaurer »).
#   restore.sh /backups/daily/xellou-2026-12-07_0200.dump [nom_de_base]
set -euo pipefail

FILE="${1:?Fichier de sauvegarde attendu}"
TARGET="${2:-xellou_restore}"
[ -f "$FILE" ] || { echo "Fichier introuvable : $FILE" >&2; exit 1; }
if [ "$TARGET" = "${PGDATABASE:-xellou}" ] && [ "${FORCE:-0}" != "1" ]; then
  echo "Refusé : $TARGET est la base en service. Restaurez dans une autre base, ou FORCE=1 après avoir arrêté l'API." >&2
  exit 1
fi

echo "Restauration de $FILE dans la base « $TARGET »…"
psql -v ON_ERROR_STOP=1 -d postgres -qc "DROP DATABASE IF EXISTS \"$TARGET\";" -c "CREATE DATABASE \"$TARGET\";"
# TimescaleDB : la restauration se fait entre pre_restore() et post_restore().
psql -v ON_ERROR_STOP=1 -d "$TARGET" -qc "CREATE EXTENSION IF NOT EXISTS timescaledb;" -c "SELECT timescaledb_pre_restore();" >/dev/null
pg_restore --no-owner --no-privileges --exit-on-error -d "$TARGET" "$FILE" 2> >(grep -v 'circular foreign-key' >&2 || true) || {
  psql -d "$TARGET" -qc "SELECT timescaledb_post_restore();" >/dev/null; exit 1; }
psql -v ON_ERROR_STOP=1 -d "$TARGET" -qc "SELECT timescaledb_post_restore();" >/dev/null
echo "Base « $TARGET » restaurée."
