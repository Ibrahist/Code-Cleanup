# syntax=docker/dockerfile:1.7

FROM node:22-bookworm-slim AS base
RUN corepack enable && corepack prepare pnpm@10.6.5 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* ./
COPY packages/scanner/package.json ./packages/scanner/package.json
COPY apps/web/package.json ./apps/web/package.json
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
RUN pnpm install --frozen-lockfile || pnpm install

FROM deps AS builder
ENV NEXT_STANDALONE=1
COPY tsconfig.base.json ./
COPY packages/scanner ./packages/scanner
COPY apps/web ./apps/web
COPY skill ./skill
COPY scripts/stage-worker-deps.mjs ./scripts/stage-worker-deps.mjs
RUN pnpm --filter @code-cleanup/scanner build \
  && pnpm --filter @code-cleanup/web build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

RUN corepack enable && corepack prepare pnpm@10.6.5 --activate \
  && apt-get update && apt-get install -y --no-install-recommends git curl ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && git config --system --add safe.directory '*' \
  && npm install -g --no-audit --no-fund eslint prettier knip depcheck madge jscpd typescript \
  && npm cache clean --force \
  && groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/dist ./apps/web/dist
COPY --from=builder --chown=nextjs:nodejs /app/packages/scanner/dist ./packages/scanner/dist
COPY --from=builder --chown=nextjs:nodejs /app/packages/scanner/package.json ./packages/scanner/package.json
COPY --from=builder --chown=nextjs:nodejs /app/skill ./skill

RUN mkdir -p /app/data /projects && chown -R nextjs:nodejs /app/data /projects

USER nextjs
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "apps/web/server.js"]
