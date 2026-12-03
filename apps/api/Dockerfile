FROM node:26.13.1-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
RUN npm install --global pnpm@12.21.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/sdk/package.json packages/sdk/package.json
COPY packages/react/package.json packages/react/package.json
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @feature-flags/sdk build
RUN DATABASE_URL=postgresql://feature_flags:ci-only@127.0.0.1:5432/feature_flags DIRECT_URL=postgresql://feature_flags:ci-only@127.0.0.1:5432/feature_flags pnpm --filter @feature-flags/api build

FROM node:26.13.1-bookworm-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /app
# Keep workspace links and generated Prisma artifacts intact. The root .dockerignore
# excludes host dependencies, build output and environment files.
COPY --from=build --chown=node:node /workspace /app
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "apps/api/dist/main.js"]
