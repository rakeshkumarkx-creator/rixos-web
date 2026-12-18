-- Staged PostgreSQL Partial Indexes & CHECK Constraints (Blueprint Rev 9, Section 6.1 + Phase 2A Final Corrections)
-- NOTE: Not executed in Phase 2A. To be appended to the initial Prisma migration upon approval.

-- Multiple active packages per member are allowed; combined investment and capping
-- are tracked at the member level on "User". (Removed uq_member_one_active_pkg.)

ALTER TABLE "User"
  ADD CONSTRAINT chk_user_combined_cap_non_negative
  CHECK (
    "combinedInvestmentUsdt" >= 0
    AND "roiCapConsumedUsdt" >= 0
    AND "workingCapConsumedUsdt" >= 0
  );

ALTER TABLE "IncomeLedger"
  ADD CONSTRAINT chk_ledger_batch_required_unless_capped
  CHECK (
    "doubleEntryBatchId" IS NOT NULL
    OR ("incomeType" = 'CAPPED_OVERFLOW' AND "entryStatus" = 'CAPPED')
    OR ("incomeType" = 'DIFFERENTIAL_INCOME' AND "entryStatus" = 'BLOCKED')
  );

ALTER TABLE "SpinCycle"
  ADD CONSTRAINT chk_spin_roi_source
  CHECK ("roiSource" IN ('SPIN', 'AUTO_ROI'));

CREATE UNIQUE INDEX uq_one_active_pool_cycle
  ON "ChampionPoolCycle"((1))
  WHERE "status" IN ('AWAITING_FIRST_CONTRIBUTION', 'COLLECTING');

CREATE UNIQUE INDEX uq_deposit_txhash_logindex
  ON "DepositRequest"("txHash", "logIndex") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX uq_withdrawal_txhash_logindex
  ON "WithdrawalRequest"("txHash", "logIndex") NULLS NOT DISTINCT
  WHERE "txHash" IS NOT NULL;

ALTER TABLE "User"
  ADD CONSTRAINT chk_user_differential_rank_range
  CHECK ("differentialRankId" BETWEEN 0 AND 9);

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

-- ============================================================================
-- Section 2: FAIL fixes - financial integrity & differential snapshots
-- (Reviewer FAIL 2026-12-17. Still STAGED / NOT EXECUTED - test on a scratch
--  PostgreSQL DB and confirm against approved Blueprint Rev 9 before applying.)
-- NOTE: PostgreSQL CHECK constraints cannot span tables, so batch totals vs
-- journal entries are enforced by DEFERRABLE INITIALLY DEFERRED constraint
-- triggers (validated at COMMIT, after all entries of the transaction exist).
-- ============================================================================

-- 2.1 WithdrawalRequest: gross must split exactly, amounts must be sane.
ALTER TABLE "WithdrawalRequest"
  ADD CONSTRAINT chk_withdrawal_amounts_non_negative
  CHECK (
    "grossAmount" > 0
    AND "netUserAmount" >= 0
    AND "companyFee" >= 0
    AND "poolFee" >= 0
  ),
  ADD CONSTRAINT chk_withdrawal_split
  CHECK ("grossAmount" = "netUserAmount" + "companyFee" + "poolFee");

-- 2.2 DoubleEntryBatch: same-row invariants (totals positive vs isBalanced flag).
ALTER TABLE "DoubleEntryBatch"
  ADD CONSTRAINT chk_batch_totals_positive
  CHECK ("totalDebit" > 0 AND "totalCredit" > 0),
  ADD CONSTRAINT chk_batch_is_balanced_matches_totals
  CHECK ("isBalanced" = ("totalDebit" = "totalCredit"));

-- 2.3 DoubleEntryBatch vs DoubleEntryJournal entries (cross-table, deferred).
CREATE OR REPLACE FUNCTION fn_assert_double_entry_batch_balanced(p_batch_id text)
RETURNS void AS $$
DECLARE
  v_total_debit  numeric;
  v_total_credit numeric;
  v_is_balanced  boolean;
  v_entry_count  bigint;
  v_entry_debit  numeric;
  v_entry_credit numeric;
BEGIN
  SELECT "totalDebit", "totalCredit", "isBalanced"
    INTO v_total_debit, v_total_credit, v_is_balanced
    FROM "DoubleEntryBatch"
   WHERE "id" = p_batch_id;
  IF NOT FOUND THEN
    RETURN; -- batch deleted in same tx (cascade); FK already guarantees this
  END IF;

  SELECT
    COUNT(*),
    COALESCE(SUM("amount") FILTER (WHERE "debitAccount" IS NOT NULL), 0),
    COALESCE(SUM("amount") FILTER (WHERE "creditAccount" IS NOT NULL), 0)
    INTO v_entry_count, v_entry_debit, v_entry_credit
    FROM "DoubleEntryJournal"
   WHERE "batchId" = p_batch_id;

  IF v_entry_count < 2 THEN
    RAISE EXCEPTION
      'DoubleEntryBatch % must have at least 2 journal entries (found %)',
      p_batch_id, v_entry_count
      USING ERRCODE = '23514';
  END IF;

  IF v_entry_debit <> v_total_debit OR v_entry_credit <> v_total_credit THEN
    RAISE EXCEPTION
      'DoubleEntryBatch % unbalanced: journal debit % / credit % <> totals debit % / credit %',
      p_batch_id, v_entry_debit, v_entry_credit, v_total_debit, v_total_credit
      USING ERRCODE = '23514';
  END IF;

  IF v_is_balanced <> (v_total_debit = v_total_credit) THEN
    RAISE EXCEPTION
      'DoubleEntryBatch % isBalanced=% inconsistent with totals debit % / credit %',
      p_batch_id, v_is_balanced, v_total_debit, v_total_credit
      USING ERRCODE = '23514';
  END IF;

  -- At COMMIT every persisted batch must actually balance. Flagging a batch
  -- isBalanced=false does NOT make an unbalanced batch committable.
  IF v_entry_debit <> v_entry_credit THEN
    RAISE EXCEPTION
      'DoubleEntryBatch % unbalanced at commit: journal debit % <> credit %',
      p_batch_id, v_entry_debit, v_entry_credit
      USING ERRCODE = '23514';
  END IF;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_validate_batch_on_journal_change()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM fn_assert_double_entry_batch_balanced(OLD."batchId");
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM fn_assert_double_entry_batch_balanced(NEW."batchId");
    IF OLD."batchId" <> NEW."batchId" THEN
      PERFORM fn_assert_double_entry_batch_balanced(OLD."batchId");
    END IF;
  ELSE
    PERFORM fn_assert_double_entry_batch_balanced(NEW."batchId");
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION fn_validate_batch_on_batch_change()
RETURNS trigger AS $$
BEGIN
  PERFORM fn_assert_double_entry_batch_balanced(NEW."id");
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_journal_validate_batch
  AFTER INSERT OR UPDATE OR DELETE ON "DoubleEntryJournal"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION fn_validate_batch_on_journal_change();

CREATE CONSTRAINT TRIGGER trg_batch_validate_entries
  AFTER INSERT OR UPDATE ON "DoubleEntryBatch"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION fn_validate_batch_on_batch_change();

-- 2.4 IncomeLedger differential snapshots (Option A, Phase 2A notes:
--     income = Eligible ROI Base x (Downline ROI % - Upline ROI %)).
-- Snapshot pct/rank fields are all-or-nothing when present, and REQUIRED
-- (with consistent math) for DIFFERENTIAL_INCOME rows. Rank snapshots must
-- stay in 0..9, matching User.differentialRankId (chk_user_differential_rank_range).
ALTER TABLE "IncomeLedger"
  ADD CONSTRAINT chk_ledger_snapshot_pcts_all_or_nothing
  CHECK (
    ("downlineRoiPct" IS NULL AND "uplineRoiPct" IS NULL AND "appliedDifferentialPct" IS NULL)
    OR ("downlineRoiPct" IS NOT NULL AND "uplineRoiPct" IS NOT NULL AND "appliedDifferentialPct" IS NOT NULL)
  ),
  ADD CONSTRAINT chk_ledger_snapshot_ranks_all_or_nothing
  CHECK (
    ("downlineRankId" IS NULL AND "uplineRankId" IS NULL AND "downlineRankName" IS NULL AND "uplineRankName" IS NULL)
    OR ("downlineRankId" IS NOT NULL AND "uplineRankId" IS NOT NULL AND "downlineRankName" IS NOT NULL AND "uplineRankName" IS NOT NULL)
  ),
  ADD CONSTRAINT chk_ledger_snapshot_rank_range
  CHECK (
    ("downlineRankId" IS NULL OR "downlineRankId" BETWEEN 0 AND 9)
    AND ("uplineRankId" IS NULL OR "uplineRankId" BETWEEN 0 AND 9)
  ),
  ADD CONSTRAINT chk_differential_snapshot_required
  CHECK (
    "incomeType" <> 'DIFFERENTIAL_INCOME'
    OR (
      "downlineRoiPct" IS NOT NULL AND "uplineRoiPct" IS NOT NULL
      AND "appliedDifferentialPct" IS NOT NULL
      AND "downlineRankId" IS NOT NULL AND "uplineRankId" IS NOT NULL
      AND "downlineRankName" IS NOT NULL AND "uplineRankName" IS NOT NULL
    )
  ),
  ADD CONSTRAINT chk_differential_pct_math
  CHECK (
    "incomeType" <> 'DIFFERENTIAL_INCOME'
    OR "entryStatus" = 'BLOCKED'
    OR "appliedDifferentialPct" = "downlineRoiPct" - "uplineRoiPct"
  ),
  ADD CONSTRAINT chk_differential_pct_non_negative
  CHECK (
    "incomeType" <> 'DIFFERENTIAL_INCOME'
    OR (
      "downlineRoiPct" >= 0 AND "uplineRoiPct" >= 0
      AND "appliedDifferentialPct" >= 0
    )
  ),
  ADD CONSTRAINT chk_differential_roi_percentage
  CHECK (
    "incomeType" <> 'DIFFERENTIAL_INCOME'
    OR "entryStatus" = 'BLOCKED'
    OR "roiPercentage" = "appliedDifferentialPct"
  );
