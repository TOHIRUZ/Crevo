-- AlterEnum
ALTER TYPE "PaymentKind" ADD VALUE 'message_purchase';

-- AlterTable
ALTER TABLE "CreatorProfile" ADD COLUMN     "acceptMessages" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Media" ADD COLUMN     "messageContentId" TEXT;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "messageId" TEXT;

-- AlterTable
ALTER TABLE "Report" ADD COLUMN     "messageId" TEXT;

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lastMessageAt" TIMESTAMP(3),
    "lastPersonalAt" TIMESTAMP(3),
    "creatorReadAt" TIMESTAMP(3),
    "userReadAt" TIMESTAMP(3),
    "creatorBlockedAt" TIMESTAMP(3),
    "userBlockedAt" TIMESTAMP(3),
    "creatorMuted" BOOLEAN NOT NULL DEFAULT false,
    "userMuted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MessageContent" (
    "id" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "creatorId" TEXT,
    "text" TEXT NOT NULL DEFAULT '',
    "teaser" TEXT NOT NULL DEFAULT '',
    "priceTiyin" INTEGER,
    "isBroadcast" BOOLEAN NOT NULL DEFAULT false,
    "minLevel" INTEGER,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessageContent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "contentId" TEXT NOT NULL,
    "fromCreator" BOOLEAN NOT NULL,
    "purchasedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Conversation_creatorId_lastPersonalAt_idx" ON "Conversation"("creatorId", "lastPersonalAt");

-- CreateIndex
CREATE INDEX "Conversation_userId_lastMessageAt_idx" ON "Conversation"("userId", "lastMessageAt");

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_creatorId_userId_key" ON "Conversation"("creatorId", "userId");

-- CreateIndex
CREATE INDEX "MessageContent_creatorId_isBroadcast_createdAt_idx" ON "MessageContent"("creatorId", "isBroadcast", "createdAt");

-- CreateIndex
CREATE INDEX "MessageContent_senderId_idx" ON "MessageContent"("senderId");

-- CreateIndex
CREATE INDEX "DirectMessage_conversationId_createdAt_idx" ON "DirectMessage"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "DirectMessage_contentId_idx" ON "DirectMessage"("contentId");

-- CreateIndex
CREATE INDEX "Media_messageContentId_position_idx" ON "Media"("messageContentId", "position");

-- CreateIndex
CREATE INDEX "Report_messageId_idx" ON "Report"("messageId");

-- AddForeignKey
ALTER TABLE "Media" ADD CONSTRAINT "Media_messageContentId_fkey" FOREIGN KEY ("messageContentId") REFERENCES "MessageContent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "DirectMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "DirectMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageContent" ADD CONSTRAINT "MessageContent_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MessageContent" ADD CONSTRAINT "MessageContent_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectMessage" ADD CONSTRAINT "DirectMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectMessage" ADD CONSTRAINT "DirectMessage_contentId_fkey" FOREIGN KEY ("contentId") REFERENCES "MessageContent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

