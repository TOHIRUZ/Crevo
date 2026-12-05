-- CreateEnum
CREATE TYPE "LedgerKind" AS ENUM ('earning', 'payout', 'payout_reversal', 'adjustment');

-- CreateEnum
CREATE TYPE "PayoutCardBrand" AS ENUM ('uzcard', 'humo');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('requested', 'processing', 'paid', 'failed', 'rejected', 'canceled');

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "kind" "LedgerKind" NOT NULL,
    "amountTiyin" INTEGER NOT NULL,
    "grossTiyin" INTEGER,
    "feeTiyin" INTEGER,
    "feeBps" INTEGER,
    "paymentId" TEXT,
    "payoutId" TEXT,
    "availableAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutCard" (
    "id" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "brand" "PayoutCardBrand" NOT NULL,
    "provider" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "cardMask" TEXT NOT NULL,
    "holderName" TEXT,
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayoutCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payout" (
    "id" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "payoutCardId" TEXT NOT NULL,
    "amountTiyin" INTEGER NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'requested',
    "provider" TEXT,
    "providerPayoutId" TEXT,
    "error" TEXT,
    "rejectReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_paymentId_key" ON "LedgerEntry"("paymentId");

-- CreateIndex
CREATE INDEX "LedgerEntry_creatorId_createdAt_idx" ON "LedgerEntry"("creatorId", "createdAt");

-- CreateIndex
CREATE INDEX "LedgerEntry_creatorId_availableAt_idx" ON "LedgerEntry"("creatorId", "availableAt");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerEntry_payoutId_kind_key" ON "LedgerEntry"("payoutId", "kind");

-- CreateIndex
CREATE INDEX "PayoutCard_creatorId_createdAt_idx" ON "PayoutCard"("creatorId", "createdAt");

-- CreateIndex
CREATE INDEX "Payout_creatorId_createdAt_idx" ON "Payout"("creatorId", "createdAt");

-- CreateIndex
CREATE INDEX "Payout_status_createdAt_idx" ON "Payout"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES "Payout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayoutCard" ADD CONSTRAINT "PayoutCard_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_payoutCardId_fkey" FOREIGN KEY ("payoutCardId") REFERENCES "PayoutCard"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- У автора одновременно не больше одной незавершённой заявки на выплату.
CREATE UNIQUE INDEX "Payout_one_open_per_creator" ON "Payout"("creatorId") WHERE "status" IN ('requested', 'processing');

-- Доход с платежей, прошедших до этой миграции: комиссия 10%, доступен через 7 дней после оплаты
-- (те же значения, что по умолчанию в коде: PLATFORM_FEE_BPS=1000, PAYOUT_HOLD_DAYS=7).
INSERT INTO "LedgerEntry" ("id", "creatorId", "kind", "amountTiyin", "grossTiyin", "feeTiyin", "feeBps", "paymentId", "availableAt", "createdAt")
SELECT 'bf_' || p."id", p."creatorId", 'earning',
       p."amountTiyin" - ROUND(p."amountTiyin" * 0.1)::int,
       p."amountTiyin", ROUND(p."amountTiyin" * 0.1)::int, 1000, p."id",
       p."updatedAt" + INTERVAL '7 days', p."updatedAt"
FROM "Payment" p
WHERE p."status" = 'succeeded';
