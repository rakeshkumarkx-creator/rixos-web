-- Mobile login + transaction password:
-- - phone becomes unique login identifier (Postgres allows many NULLs)
-- - transactionPasswordHash stores the scrypt hash of the 6-digit withdrawal PIN
ALTER TABLE "User" ADD COLUMN "transactionPasswordHash" TEXT;
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");
