# Base Railway : même image que le VPS (PostgreSQL 17 + TimescaleDB + PostGIS).
# Les disques Railway sont montés au nom de root : on donne le dossier à « postgres » avant de démarrer.
# Disque Railway à monter sur /home/postgres/pgdata.
FROM timescale/timescaledb-ha:pg17
USER root
COPY deploy/railway/db-entrypoint.sh /usr/local/bin/railway-db-entrypoint.sh
RUN chmod 755 /usr/local/bin/railway-db-entrypoint.sh
ENTRYPOINT ["/usr/local/bin/railway-db-entrypoint.sh"]
CMD ["postgres"]
