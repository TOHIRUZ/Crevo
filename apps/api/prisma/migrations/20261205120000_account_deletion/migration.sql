-- AlterTable
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "CreatorProfile" ADD COLUMN "deletedAt" TIMESTAMP(3);
