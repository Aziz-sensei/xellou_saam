#!/usr/bin/env bash
# Sauvegarde de Xellou Sam (lot 10) : base complète (format pg_dump « custom ») + photos des bêtes.
# Rotation : 7 sauvegardes quotidiennes, 4 hebdomadaires (copie du dimanche).
# Connexion à la base : variables PGHOST, PGUSER, PGPASSWORD, PGDATABASE.
set -euo pipefail

DIR="${BACKUP_ROOT:-/backups}"
KEEP_DAILY="${KEEP_DAILY:-7}"
KEEP_WEEKLY="${KEEP_WEEKLY:-4}"
STAMP="$(date -u +%Y-%m-%d_%H%M)"
mkdir -p "$DIR/daily" "$DIR/weekly"

log() { echo "[sauvegarde $(date -u +%FT%TZ)] $*"; }

DB="$DIR/daily/xellou-$STAMP.dump"
log "base → $DB"
# Fichier temporaire puis renommage : une sauvegarde interrompue n'est jamais prise pour bonne.
pg_dump --format=custom --no-owner --no-privileges --file "$DB.partial" 2> >(grep -v 'circular foreign-key' >&2 || true)
mv "$DB.partial" "$DB"

if [ -d /data/storage ]; then
  PHOTOS="$DIR/daily/photos-$STAMP.tar.gz"
  log "photos → $PHOTOS"
  tar -czf "$PHOTOS.partial" -C /data storage
  mv "$PHOTOS.partial" "$PHOTOS"
fi

# Le dimanche (ou WEEKLY=1) : copie hebdomadaire.
if [ "$(date -u +%u)" = "7" ] || [ "${WEEKLY:-0}" = "1" ]; then
  cp "$DB" "$DIR/weekly/"
  [ -n "${PHOTOS:-}" ] && cp "$PHOTOS" "$DIR/weekly/"
  log "copie hebdomadaire faite"
fi

prune() { # dossier, motif, nombre gardé
  ls -1t "$1"/$2 2>/dev/null | tail -n +"$(( $3 + 1 ))" | xargs -r rm -f --
}
prune "$DIR/daily" 'xellou-*.dump' "$KEEP_DAILY"
prune "$DIR/daily" 'photos-*.tar.gz' "$KEEP_DAILY"
prune "$DIR/weekly" 'xellou-*.dump' "$KEEP_WEEKLY"
prune "$DIR/weekly" 'photos-*.tar.gz' "$KEEP_WEEKLY"

log "terminé ($(du -h "$DB" | cut -f1))"
