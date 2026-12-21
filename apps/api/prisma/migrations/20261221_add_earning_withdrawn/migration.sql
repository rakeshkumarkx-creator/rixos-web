-- Add per-wallet earning-withdrawn counter.
-- Historical completed withdrawals are intentionally NOT backfilled by this
-- migration; a dry-run derived from WITHDRAWAL_HOLD journal entries must be
-- reviewed and approved separately before any backfill is applied.
ALTER TABLE "Wallet" ADD COLUMN "earningWithdrawn" DECIMAL(18,4) NOT NULL DEFAULT 0;
