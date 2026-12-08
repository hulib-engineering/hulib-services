-- Stories published before this release count as already announced.
ALTER TABLE "story" ADD COLUMN "announcedAt" TIMESTAMP(6);
UPDATE "story" SET "announcedAt" = CURRENT_TIMESTAMP WHERE "publishStatus" = 2;
