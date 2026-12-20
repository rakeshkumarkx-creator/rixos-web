-- Binary placement: persist the LEFT/RIGHT side explicitly chosen at registration.
-- Safety: existing members keep placementSide = NULL. Their actual placement
-- cannot be verified from sponsor/joining data, so nothing is auto-assigned.
-- NULL placements remain unrestricted by the unique index below (Postgres
-- treats NULLs as distinct), so existing sponsor trees are fully preserved.
CREATE TYPE "BinaryPlacementSide" AS ENUM ('LEFT', 'RIGHT');

ALTER TABLE "User" ADD COLUMN "placementSide" "BinaryPlacementSide";

CREATE UNIQUE INDEX "User_sponsorId_placementSide_key" ON "User"("sponsorId", "placementSide");
