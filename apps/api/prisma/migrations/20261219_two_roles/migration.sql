-- Two-role architecture: exactly SUPER_ADMIN and MEMBER exist.
--
-- SAFETY PRECONDITION (manual step, no automatic promotion):
-- Before running this migration on ANY existing database, an operator must
-- explicitly disposition every user still holding role = 'SUB_ADMIN'
-- (promote, demote to MEMBER, or deactivate — per-user decision only).
-- This migration deliberately contains NO blanket UPDATE that promotes
-- SUB_ADMIN users: the assertion below makes the migration fail loudly
-- while any SUB_ADMIN row remains, instead of guessing intent.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "User" WHERE role = 'SUB_ADMIN') THEN
    RAISE EXCEPTION 'SUB_ADMIN users remain: disposition them manually first (no automatic promotion).';
  END IF;
END $$;

-- Recreate the Role enum without SUB_ADMIN (Postgres cannot drop enum values).
CREATE TYPE "Role_new" AS ENUM ('MEMBER', 'SUPER_ADMIN');
ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "role" TYPE "Role_new" USING (role::text::"Role_new");
ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'MEMBER';
DROP TYPE "Role";
ALTER TYPE "Role_new" RENAME TO "Role";
