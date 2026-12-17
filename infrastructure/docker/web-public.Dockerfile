FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@latest --activate
WORKDIR /app

COPY package.json pnpm-lock.yaml next.config.ts tsconfig.json ./
COPY src ./src
COPY public ./public

RUN pnpm install --frozen-lockfile
RUN pnpm build

EXPOSE 8080
CMD ["pnpm", "start"]
