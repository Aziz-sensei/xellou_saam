# Image de l'API Xellou Sam (lot 10). Construire depuis la racine du dépôt :
#   docker build -f deploy/api.Dockerfile -t xellou-api .
# Cibles : « build » (outils complets : migrations, données de démonstration), « runtime » (API seule, VPS)
# et « railway » (dernière étape, construite par défaut : migrations puis API, avec les outils).

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY packages/shared packages/shared
COPY apps/api apps/api
# prisma generate lit prisma.config.ts, qui exige une adresse de base (jamais utilisée ici).
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npm run build -w @xellou/api
WORKDIR /app/apps/api

FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    STORAGE_DIR=/data/storage
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev --no-audit --no-fund -w @xellou/api -w @xellou/shared \
 && npm cache clean --force \
 && mkdir -p /data/storage && chown node:node /data/storage
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
USER node
WORKDIR /app/apps/api
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health >/dev/null || exit 1
CMD ["node", "dist/main.js"]

# Railway (un seul service) : applique les migrations puis démarre l'API. Les outils restent disponibles
# pour « railway ssh » (données de démonstration, premier administrateur, simulateur).
FROM build AS railway
ENV NODE_ENV=production \
    HOST=:: \
    PORT=3000 \
    STORAGE_DIR=/data/storage
RUN mkdir -p /data/storage
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && exec node dist/main.js"]
