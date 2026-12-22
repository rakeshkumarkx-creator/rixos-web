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

RUN pnpm --filter @rixos/shared-types build && pnpm --filter @rixos/shared-config build

# NEXT_PUBLIC_* values are inlined at build time — pass via compose build args.
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_REAL_MONEY_OPERATIONS_ENABLED=false
ARG NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_REAL_MONEY_OPERATIONS_ENABLED=$NEXT_PUBLIC_REAL_MONEY_OPERATIONS_ENABLED
ENV NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=$NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID

RUN pnpm --filter @rixos/web-portal build

EXPOSE 3001
CMD ["pnpm", "--filter", "@rixos/web-portal", "start"]
