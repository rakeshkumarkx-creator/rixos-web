# RIXOS Global Digital Ecosystem

Modular monorepo infrastructure for the RIXOS Global Digital Ecosystem (Phase 2A setup).

> **Safety Gate:** `REAL_MONEY_OPERATIONS_ENABLED=false` is enforced across all environments until formal legal/compliance sign-off and Stage 2G security audit completion.

## Repository Structure

- **Root (`/`)**: Preserved existing public website (`rixos-web`, baseline commit `f30f474` in Git history).
- **`apps/api/`**: NestJS + TypeScript REST API, BullMQ worker scaffolding, and Prisma ORM (`26` models).
- **`apps/web-portal/`**: Next.js (App Router) + React + TypeScript + Tailwind CSS frontend for Member & Admin panels.
- **`packages/shared-types/`**: Shared TypeScript enums, interfaces, and safety constants.
- **`packages/shared-config/`**: Shared environment/network/package configuration constants.
- **`infrastructure/docker/`**: Dockerfiles and PostgreSQL initialization scripts.
- **`infrastructure/nginx/`**: Reverse proxy routing (`/api` -> `api`, `/portal` -> `web-portal`, `/` -> `web-public`).
- **`docs/`**: Phase 2A architecture and schema notes.

## Quick Start (Local / Docker)

1. Copy `.env.example` to `.env` and fill in local secrets (keep `REAL_MONEY_OPERATIONS_ENABLED=false`).
2. Install workspace dependencies:
   ```bash
   pnpm install
   ```
3. Validate Prisma schema (no migration executed in Phase 2A):
   ```bash
   pnpm --filter @rixos/api prisma:validate
   ```
4. Start infrastructure with Docker Compose (on a Docker-enabled host):
   ```bash
   docker compose up -d postgres redis
   ```
