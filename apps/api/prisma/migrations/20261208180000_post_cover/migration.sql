-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "coverMediaId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Post_coverMediaId_key" ON "Post"("coverMediaId");

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_coverMediaId_fkey" FOREIGN KEY ("coverMediaId") REFERENCES "Media"("id") ON DELETE SET NULL ON UPDATE CASCADE;

