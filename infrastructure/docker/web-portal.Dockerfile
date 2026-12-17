FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json ./
COPY apps/web-portal/package.json apps/web-portal/
COPY packages/shared-types/package.json packages/shared-types/
COPY packages/shared-config/package.json packages/shared-config/

RUN pnpm install --filter @rixos/web-portal... --frozen-lockfile=false

COPY packages/shared-types packages/shared-types
COPY packages/shared-config packages/shared-config
COPY apps/web-portal apps/web-portal

RUN pnpm --filter @rixos/web-portal build

EXPOSE 3001
CMD ["pnpm", "--filter", "@rixos/web-portal", "start"]
