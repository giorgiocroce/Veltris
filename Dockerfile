# VELTRIS: un'unica immagine con API, interfaccia web, worker e strumenti di database.
# I servizi di docker-compose.yml la avviano con comandi diversi.
# Immagine Debian completa: include già OpenSSL, richiesto dai motori di Prisma
FROM node:22.23.0-bookworm AS build
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY packages/db/package.json packages/db/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
RUN pnpm install --frozen-lockfile
COPY . .
# L'interfaccia inoltra /api al servizio "api" della rete docker (indirizzo fissato in fase di build da Next.js)
ARG API_URL=http://api:4000
ENV API_URL=$API_URL
RUN pnpm build

FROM node:22.23.0-bookworm AS runtime
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app /app
RUN chmod +x /app/infra/docker/*.sh && useradd --system --uid 10001 veltris \
  && mkdir -p /data/storage /run/veltris && chown -R veltris /data /run/veltris
USER veltris
ENTRYPOINT ["/app/infra/docker/entrypoint.sh"]
CMD ["node", "apps/api/dist/main.js"]
