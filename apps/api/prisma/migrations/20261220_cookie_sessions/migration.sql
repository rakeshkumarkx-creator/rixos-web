-- Cookie sessions: opaque session tokens (hashed in RefreshSession) replace JWT bearer tokens.
-- Also carries View-As impersonation linkage for full-access audited admin sessions.
ALTER TABLE "RefreshSession" ADD COLUMN "impersonatedByAdminId" TEXT;
ALTER TABLE "RefreshSession" ADD COLUMN "impersonatorSessionId" TEXT;

CREATE INDEX "RefreshSession_impersonatedByAdminId_idx" ON "RefreshSession"("impersonatedByAdminId");
