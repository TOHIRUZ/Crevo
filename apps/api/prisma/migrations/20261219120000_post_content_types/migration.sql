
-- CreateEnum
CREATE TYPE "ImageLayout" AS ENUM ('gallery', 'slideshow');

-- CreateEnum
CREATE TYPE "EmbedProvider" AS ENUM ('youtube', 'vimeo', 'rutube', 'link');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MediaKind" ADD VALUE 'audio';
ALTER TYPE "MediaKind" ADD VALUE 'file';

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "imageLayout" "ImageLayout" NOT NULL DEFAULT 'gallery',
ADD COLUMN     "slideSec" INTEGER NOT NULL DEFAULT 5;

-- CreateTable
CREATE TABLE "PostEmbed" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "provider" "EmbedProvider" NOT NULL,
    "url" TEXT NOT NULL,
    "externalId" TEXT,
    "startSec" INTEGER,
    "title" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostEmbed_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PostEmbed_postId_position_idx" ON "PostEmbed"("postId", "position");

-- AddForeignKey
ALTER TABLE "PostEmbed" ADD CONSTRAINT "PostEmbed_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

