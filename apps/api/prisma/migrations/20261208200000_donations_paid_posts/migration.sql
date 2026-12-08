-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentKind" ADD VALUE 'donation';
ALTER TYPE "PaymentKind" ADD VALUE 'post_purchase';

-- DropForeignKey
ALTER TABLE "Payment" DROP CONSTRAINT "Payment_tierId_fkey";

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "priceTiyin" INTEGER;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "message" TEXT,
ADD COLUMN     "postId" TEXT,
ALTER COLUMN "tierId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PostPurchase" (
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostPurchase_pkey" PRIMARY KEY ("postId","userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PostPurchase_paymentId_key" ON "PostPurchase"("paymentId");

-- CreateIndex
CREATE INDEX "PostPurchase_userId_createdAt_idx" ON "PostPurchase"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "Tier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostPurchase" ADD CONSTRAINT "PostPurchase_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostPurchase" ADD CONSTRAINT "PostPurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

