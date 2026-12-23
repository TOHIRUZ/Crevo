-- CreateEnum
CREATE TYPE "StudioMode" AS ENUM ('content', 'courses', 'both');

-- AlterTable
ALTER TABLE "CreatorProfile" ADD COLUMN "studioMode" "StudioMode";
