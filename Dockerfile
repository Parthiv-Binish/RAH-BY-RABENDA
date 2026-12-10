# Shared monorepo build context. Build with --target api or --target storefront.
FROM node:22-bookworm-slim AS workspace
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/storefront/package.json apps/storefront/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --frozen-lockfile
COPY . .

FROM workspace AS api
RUN pnpm --filter @rah/contracts build && pnpm --filter @rah/api build
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
EXPOSE 4000
CMD ["pnpm", "--filter", "@rah/api", "start"]

FROM workspace AS storefront
RUN pnpm --filter @rah/contracts build && pnpm --filter @rah/storefront build
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["pnpm", "--filter", "@rah/storefront", "start"]
