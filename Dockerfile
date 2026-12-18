# syntax=docker/dockerfile:1.7
# Kgosi storefront — production image.
#
# Two targets are built from this file:
#   app      → the Next.js server (standalone output), what Traefik routes to.
#   migrate  → a one-shot job that runs `prisma migrate deploy` (and, on request,
#              the seed) before the app starts. See deploy/docker-compose.yml.
#
# Debian slim (not Alpine) so Prisma's query engine finds OpenSSL 3 without extra
# binaryTargets.

# The base image is written out in full (not through an ARG) so Dependabot can
# propose updates to it.

# ── deps: full install (dev deps included; the build and the migrator need them)
FROM node:25-bookworm-slim AS deps
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

# ── build: generate the Prisma client and build Next.js
FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# Placeholder only: pages render per request (force-dynamic in app/layout.tsx),
# so the build never connects to a database.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build?schema=public"
# Next 15.5 crashes when Google Fonts returns a font URL with no extension;
# see scripts/patch-next-font-ext.cjs. Remove once on Next 16.
RUN node scripts/patch-next-font-ext.cjs && npx prisma generate && npm run build

# ── migrate: prisma CLI + schema + migrations + seed (one-shot job)
FROM deps AS migrate
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
COPY lib ./lib
RUN npx prisma generate
ENV NODE_ENV=production
# Run the one-shot job as the image's unprivileged `node` user, not root.
USER node
CMD ["npx", "prisma", "migrate", "deploy"]

# ── app: minimal runtime from Next's standalone output
FROM node:25-bookworm-slim AS app
# Pull Debian's latest security fixes; the base image can lag behind them.
RUN apt-get update && apt-get upgrade -y --no-install-recommends \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  # The server only needs `node`. Remove the package managers the base image
  # ships (npm, npx, corepack, yarn): they are never used at runtime and carry
  # their own vulnerable dependencies.
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
     /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
     /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-*
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 nodejs && useradd --system --uid 1001 --gid nodejs nextjs
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
# Files the site serves as they are, such as the icon font (public/fonts).
COPY --from=build --chown=nextjs:nodejs /app/public ./public
USER nextjs
EXPOSE 3000
CMD ["node", "server.js"]
