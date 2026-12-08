-- CreateEnum
CREATE TYPE "SubscriptionEventKind" AS ENUM ('started', 'ended');

-- AlterTable
ALTER TABLE "WatchProgress" ADD COLUMN     "completedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "SubscriptionEvent" (
    "id" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "subscriberId" TEXT NOT NULL,
    "kind" "SubscriptionEventKind" NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SubscriptionEvent_creatorId_at_idx" ON "SubscriptionEvent"("creatorId", "at");

-- CreateIndex
CREATE INDEX "WatchProgress_postId_createdAt_idx" ON "WatchProgress"("postId", "createdAt");

-- AddForeignKey
ALTER TABLE "SubscriptionEvent" ADD CONSTRAINT "SubscriptionEvent_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Заполняем историю по имеющимся данным (id в духе cuid не нужен: достаточно уникальной строки).
UPDATE "WatchProgress" SET "completedAt" = "updatedAt" WHERE "completed" = true;

INSERT INTO "SubscriptionEvent" ("id", "creatorId", "subscriberId", "kind", "at")
SELECT 'bf_s_' || "id", "creatorId", "subscriberId", 'started', "createdAt" FROM "Subscription";

INSERT INTO "SubscriptionEvent" ("id", "creatorId", "subscriberId", "kind", "at")
SELECT 'bf_e_' || "id", "creatorId", "subscriberId", 'ended', "updatedAt" FROM "Subscription" WHERE "status" = 'expired';
