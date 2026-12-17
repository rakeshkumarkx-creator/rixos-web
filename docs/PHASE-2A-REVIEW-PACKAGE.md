# RIXOS Global Digital Ecosystem — Phase 2A Review Package (Frozen)

- **Branch:** `phase-2a-setup` (branched from `main` at `ee1be90`)
- **Approved Public Website Baseline:** `f30f474` (preserved in Git history; zero public website files modified in Phase 2A)
- **Safety Gate:** `REAL_MONEY_OPERATIONS_ENABLED=false`
- **Migration Status:** Not executed (staged only, awaiting independent Codex review and final approval)
- **Docker Validation Status:** Pending (`docker` / `docker-compose` unavailable on Android/Termux host)

---

## 1. Git Diff Summary

### 1.1 Pre-Phase-2A Baseline (`f30f474..ee1be90`)
`81 files changed, 6520 insertions(+), 38 deletions(-)` (pre-existing `main` commits `2db8030`–`ee1be90` migrating the static HTML site to Next.js).

### 1.2 Phase 2A Changes (`ee1be90..phase-2a-setup`)
- **Modified tracked file:** `tsconfig.json` (excluded `apps` and `packages` from root Next.js typecheck):
```diff
--- a/tsconfig.json
+++ b/tsconfig.json
@@ -19,5 +19,5 @@
     }
   },
   "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
-  "exclude": ["node_modules"]
+  "exclude": ["node_modules", "apps", "packages"]
 }
```
- **Modified lockfile:** `pnpm-lock.yaml` (updated for 5 workspace projects).
- **Public website files (`src/`, `public/`, `*.html`, `styles/`, `next.config.ts`, `vercel.json`, `package.json`):** Untouched.

---

## 2. Monorepo Folder Structure

- Root: `pnpm-workspace.yaml`, `.env.example`, `docker-compose.yml`, `README.md` (plus preserved root Next.js public site)
- `apps/api/`:
  - `nest-cli.json`, `package.json`, `tsconfig.json`, `tsconfig.build.json`
  - `prisma/schema.prisma` (26 models)
  - `prisma/sql/01_partial_indexes_and_checks.sql` (staged SQL constraints, unexecuted)
  - `src/main.ts`, `src/app.module.ts`
  - `src/prisma/prisma.module.ts`, `src/prisma/prisma.service.ts`
  - `src/health/health.module.ts`, `src/health/health.controller.ts`
  - `src/modules/` (20 module placeholders: `admin`, `audit-logs`, `auth`, `casino-integration`, `champion-pool`, `daily-spin`, `deposits`, `differential-income`, `direct-income`, `excellence-award`, `generation-income`, `income-ledger`, `members`, `packages`, `same-rank-extra`, `system-settings`, `team-business-reward`, `users`, `wallets`, `withdrawals`)
- `apps/web-portal/`:
  - `package.json`, `tsconfig.json`, `next.config.ts` (`basePath: '/portal'`), `postcss.config.mjs`
  - `src/app/layout.tsx`, `src/app/globals.css`, `src/app/page.tsx`, `src/app/api/health/route.ts`
- `packages/shared-types/`: `package.json`, `tsconfig.json`, `src/index.ts`
- `packages/shared-config/`: `package.json`, `tsconfig.json`, `src/index.ts`
- `infrastructure/`:
  - `docker/api.Dockerfile`, `docker/web-portal.Dockerfile`, `docker/web-public.Dockerfile`, `docker/postgres-init/01-extensions.sql`
  - `nginx/nginx.conf`
- `docs/`: `PHASE-2A-INFRASTRUCTURE.md`, `PHASE-2A-REVIEW-PACKAGE.md`

---

## 3. Dependency Configuration

`pnpm-workspace.yaml` uses an explicit `allowBuilds` allowlist (no `dangerouslyAllowAllBuilds`):

```yaml
packages:
  - "apps/*"
  - "packages/*"

allowBuilds:
  '@prisma/client': true
  '@prisma/engines': true
  msgpackr-extract: false
  prisma: true
```

Workspace packages:
- `@rixos/api`: `@nestjs/common`, `@nestjs/config`, `@nestjs/core`, `@nestjs/platform-express`, `@prisma/client` (`^6.4.0`), `prisma` (`^6.4.0`), `bullmq`, `ioredis`, `reflect-metadata`, `rxjs`, `@rixos/shared-config`, `@rixos/shared-types`
- `@rixos/web-portal`: `next` (`^15.3.0`), `react` (`^19.0.0`), `react-dom` (`^19.0.0`), `tailwindcss` (`^4.0.0`), `@tailwindcss/postcss`, `@rixos/shared-config`, `@rixos/shared-types`
- `@rixos/shared-types` & `@rixos/shared-config`: `typescript` (`^5.7.0`)

---

## 4. Prisma Schema & Migration Files (Not Executed)

- **Schema:** [apps/api/prisma/schema.prisma](file:///data/user/0/ai.antigem/files/home/projects/rixos-web/apps/api/prisma/schema.prisma) — 26 models validated via `prisma validate` and `prisma generate` (`v6.19.3`).
- **`P-06` Confirmed:** `PackagePlan.bvValue` updated to `// 1 USDT = 1 BV (P-06 confirmed)`.
- **Differential Income (Option A):** `IncomeLedger` preserves `eligibleRoiBase`, `roiPercentage`, `incomeType = DIFFERENTIAL_INCOME`, and `SAME_RANK_EXTRA_20` (with `Wallet.blockedDifferential`).
- **Staged SQL Constraints (Unexecuted):** [apps/api/prisma/sql/01_partial_indexes_and_checks.sql](file:///data/user/0/ai.antigem/files/home/projects/rixos-web/apps/api/prisma/sql/01_partial_indexes_and_checks.sql)
  - `uq_member_one_active_pkg` on `MemberPackage("userId") WHERE "status" = 'ACTIVE'`
  - `uq_one_active_pool_cycle` on `ChampionPoolCycle((1)) WHERE "status" IN ('AWAITING_FIRST_CONTRIBUTION', 'COLLECTING')`
  - `chk_journal_exactly_one_side`, `chk_journal_positive_amount`, `chk_bv_remaining_bounds`, `chk_pair_distinct_packages`, `chk_pool_non_negative`, `chk_pool_rank_1_to_3`

---

## 5. Champion Pool Constraints & Multiple Payouts Confirmation

- **Confirmed:** Admin can reward **any member** (`ChampionPoolPayout.userId` references `User` with no rank or referral restriction at the database layer).
- **Confirmed:** Admin can issue **multiple payouts to the same member in one cycle**: `@@unique([cycleId, userId])` was removed from `ChampionPoolPayout` and replaced with `@@index([cycleId, userId])`.
- **Note for Codex Review:** `@@unique([cycleId, rankPosition])` + `chk_pool_rank_1_to_3` (`rankPosition BETWEEN 1 AND 3`) still caps each cycle to at most 3 rank-slot payouts (1, 2, 3), where the same `userId` can occupy multiple rank slots. If >3 payouts per cycle or duplicate `rankPosition` values are ever required, `@@unique([cycleId, rankPosition])` can be relaxed in a later stage.

---

## 6. Verification Summary

- `pnpm install --no-frozen-lockfile` — **PASS**
- `pnpm --filter @rixos/api prisma:validate` — **PASS**
- `pnpm --filter @rixos/api prisma:generate` — **PASS**
- `pnpm --filter @rixos/api build` & `typecheck` — **PASS**
- `pnpm --filter @rixos/web-portal typecheck` & `build` — **PASS**
- Root `pnpm run typecheck` — **PASS**
- `docker compose` validation & `prisma migrate` — **PENDING** (Docker unavailable on Termux; migration held for approval)
