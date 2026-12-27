-- CreateEnum
CREATE TYPE "SubscriptionReminderKind" AS ENUM ('ending', 'trial_ending', 'no_card', 'payment_failed', 'last_chance', 'ended', 'new_posts');

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "canceledAt" TIMESTAMP(3),
ADD COLUMN     "endedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PromoCode" ADD COLUMN     "winback" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "SubscriptionReminder" (
    "subscriptionId" TEXT NOT NULL,
    "kind" "SubscriptionReminderKind" NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SubscriptionReminder_pkey" PRIMARY KEY ("subscriptionId","kind","periodEnd")
);

-- AddForeignKey
ALTER TABLE "SubscriptionReminder" ADD CONSTRAINT "SubscriptionReminder_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Уже закончившимся подпискам проставляем дату окончания: из истории, а если её нет, конец периода.
UPDATE "Subscription" s
SET "endedAt" = COALESCE(
  (SELECT MAX(e."at") FROM "SubscriptionEvent" e
    WHERE e."creatorId" = s."creatorId" AND e."subscriberId" = s."subscriberId" AND e."kind" = 'ended'),
  s."currentPeriodEnd"
)
WHERE s."status" = 'expired';
