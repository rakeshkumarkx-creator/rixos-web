-- Add editable profile fields: phone and profile photo (data URL / URL, stored as text)
ALTER TABLE "User" ADD COLUMN "phone" TEXT;
ALTER TABLE "User" ADD COLUMN "profilePhotoUrl" TEXT;
