FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/shared-config/package.json packages/shared-config/

RUN pnpm install --filter @rixos/api... --frozen-lockfile=false

COPY packages/shared-types packages/shared-types
COPY packages/shared-config packages/shared-config
COPY apps/api apps/api

RUN pnpm --filter @rixos/shared-types build && pnpm --filter @rixos/shared-config build
RUN pnpm --filter @rixos/api prisma:generate
RUN pnpm --filter @rixos/api build

EXPOSE 4000
CMD ["node", "apps/api/dist/main.js"]
