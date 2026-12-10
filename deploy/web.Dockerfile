# Application Web + Caddy (HTTPS automatique, lot 10). Construire depuis la racine du dépôt :
#   docker build -f deploy/web.Dockerfile -t xellou-web .

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --no-audit --no-fund
COPY packages/shared packages/shared
COPY apps/web apps/web
RUN npm run build -w @xellou/web

FROM caddy:2-alpine
# Railway : CADDYFILE=deploy/railway/Caddyfile (variable du service, passée à la construction).
ARG CADDYFILE=deploy/Caddyfile
COPY ${CADDYFILE} /etc/caddy/Caddyfile
COPY --from=build /app/apps/web/dist /srv
