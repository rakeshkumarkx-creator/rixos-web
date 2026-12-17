# RIXOS Global Digital Ecosystem — Phase 2A Infrastructure Notes

## 1. Safety & Compliance Gate
- `REAL_MONEY_OPERATIONS_ENABLED=false` is enforced across `.env.example`, `packages/shared-config`, `apps/api`, `apps/web-portal`, and `docker-compose.yml`.
- Zero real USDT transfers, live blockchain broadcasts, real withdrawals, real ROI credits, recruitment-linked payouts, or live casino transactions are permitted in Phase 2A.

## 2. Database & Prisma Schema Notes (26 Models)
- `apps/api/prisma/schema.prisma` preserves all **26 models** from Rev 9 (Section 6.2).
- `apps/api/prisma/sql/01_partial_indexes_and_checks.sql` stages the PostgreSQL partial unique indexes (`uq_member_one_active_pkg`, `uq_one_active_pool_cycle`) and `CHECK` constraints (Section 6.1) for inclusion in the initial migration once explicitly approved.

### Verified Business & Schema Alignments
1. **`P-06` Confirmed (`1 USDT = 1 BV`):** Stale pending comment removed from `PackagePlan.bvValue`.
2. **Differential Income (Option A):** `IncomeLedger` includes `eligibleRoiBase`, `roiPercentage`, `incomeType = DIFFERENTIAL_INCOME`, and `SAME_RANK_EXTRA_20` (with `Wallet.blockedDifferential`), matching `Eligible ROI Base × (Downline ROI % − Upline ROI %)`.
3. **Champion Pool Multiple Payouts per Member:** `ChampionPoolPayout` uses `@@index([cycleId, userId])` (instead of `@@unique([cycleId, userId])`), allowing Admin to reward any member, including multiple payouts to the same member in a single cycle.

### Remaining Schema Observations (Not Silently Altered)
1. **`DepositRequest.txHash` (`@unique`) vs `@@unique([txHash, logIndex])`**: Having `@unique` on `txHash` alone prevents storing multiple `Transfer` log entries (`logIndex`) from the same transaction hash, making `@@unique([txHash, logIndex])` redundant unless `txHash`-level uniqueness is removed in a future confirmed schema revision.
2. **`DepositRequest` / `WithdrawalRequest` & `DoubleEntryBatch`**: Both models link to `DoubleEntryBatch` via `referenceType`/`referenceId` rather than a direct `doubleEntryBatchId` foreign key (unlike `MemberPackage` or `WalletTransfer`).
