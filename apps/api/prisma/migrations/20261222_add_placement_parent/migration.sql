-- Spillover placement: track the placement parent separately from the
-- sponsor. The old (sponsorId, placementSide) uniqueness no longer holds
-- once a sponsor's directs can spill into free legs further downline.
DROP INDEX IF EXISTS "User_sponsorId_placementSide_key";
ALTER TABLE "User" ADD COLUMN "placementParentId" TEXT;
CREATE INDEX "User_placementParentId_idx" ON "User"("placementParentId");
CREATE UNIQUE INDEX "User_placementParentId_placementSide_key" ON "User"("placementParentId", "placementSide");
ALTER TABLE "User" ADD CONSTRAINT "User_placementParentId_fkey" FOREIGN KEY ("placementParentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
