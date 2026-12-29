-- Admin-controlled ROI block flag (spin + auto ROI), default allowed.
ALTER TABLE "User" ADD COLUMN "isRoiBlocked" BOOLEAN NOT NULL DEFAULT false;
