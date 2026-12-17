-- Staged PostgreSQL Partial Indexes & CHECK Constraints (Blueprint Rev 9, Section 6.1)
-- NOTE: Not executed in Phase 2A. To be appended to the initial Prisma migration upon approval.

CREATE UNIQUE INDEX uq_member_one_active_pkg
  ON "MemberPackage"("userId")
  WHERE "status" = 'ACTIVE';

CREATE UNIQUE INDEX uq_one_active_pool_cycle
  ON "ChampionPoolCycle"((1))
  WHERE "status" IN ('AWAITING_FIRST_CONTRIBUTION', 'COLLECTING');

ALTER TABLE "DoubleEntryJournal"
  ADD CONSTRAINT chk_journal_exactly_one_side
  CHECK (
    ("debitAccount" IS NOT NULL AND "creditAccount" IS NULL)
    OR ("debitAccount" IS NULL AND "creditAccount" IS NOT NULL)
  ),
  ADD CONSTRAINT chk_journal_positive_amount
  CHECK ("amount" > 0);

ALTER TABLE "TeamBvLedger"
  ADD CONSTRAINT chk_bv_remaining_bounds
  CHECK ("remainingFreshBv" >= 0 AND "remainingFreshBv" <= "bvAmount");

ALTER TABLE "ExcellencePairMatch"
  ADD CONSTRAINT chk_pair_distinct_packages
  CHECK ("firstDirectPkgId" <> "secondDirectPkgId");

ALTER TABLE "ChampionPoolCycle"
  ADD CONSTRAINT chk_pool_non_negative
  CHECK ("totalCollected" >= 0);

ALTER TABLE "ChampionPoolPayout"
  ADD CONSTRAINT chk_pool_rank_1_to_3
  CHECK ("rankPosition" BETWEEN 1 AND 3);
