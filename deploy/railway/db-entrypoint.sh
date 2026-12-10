#!/bin/bash
# Prépare le disque Railway puis lance l'entrée d'origine de l'image en tant que « postgres ».
set -euo pipefail
mkdir -p "$PGDATA"
# Railway crée parfois « lost+found » à la racine du disque : PGDATA est un sous-dossier, il ne gêne pas.
chown postgres:postgres /home/postgres/pgdata "$PGDATA"
chmod 700 "$PGDATA"
exec setpriv --reuid=postgres --regid=postgres --init-groups /docker-entrypoint.sh "$@"
