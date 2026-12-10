# Build with --target api or --target storefront. Runtime stages install production dependencies only.
FROM node:22-bookworm-slim AS workspace
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/storefront/package.json apps/storefront/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --frozen-lockfile
COPY . .

FROM workspace AS api-build
RUN pnpm --filter @rah/contracts build && pnpm --filter @rah/api build

FROM node:22-bookworm-slim AS api
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/storefront/package.json apps/storefront/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --prod --filter @rah/api --frozen-lockfile
COPY --from=api-build /app/apps/api/dist ./apps/api/dist
COPY --from=api-build /app/db ./db
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000
RUN chown -R node:node /app
USER node
EXPOSE 4000
CMD ["pnpm", "--filter", "@rah/api", "start"]

FROM workspace AS storefront-build
RUN pnpm --filter @rah/contracts build && pnpm --filter @rah/storefront build

FROM node:22-bookworm-slim AS storefront
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.12.1 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/storefront/package.json apps/storefront/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN pnpm install --prod --filter @rah/storefront --frozen-lockfile
COPY --from=storefront-build /app/apps/storefront/.next ./apps/storefront/.next
COPY --from=storefront-build /app/apps/storefront/next.config.ts ./apps/storefront/next.config.ts
COPY --from=storefront-build /app/apps/storefront/tsconfig.json ./apps/storefront/tsconfig.json
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 NEXT_TELEMETRY_DISABLED=1
RUN chown -R node:node /app
USER node
EXPOSE 3000
CMD ["pnpm", "--filter", "@rah/storefront", "start"]
