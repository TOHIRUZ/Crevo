-- CreateTable
CREATE TABLE "TvLogin" (
    "id" TEXT NOT NULL,
    "deviceCodeHash" TEXT NOT NULL,
    "userCode" TEXT NOT NULL,
    "userId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TvLogin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TvLogin_deviceCodeHash_key" ON "TvLogin"("deviceCodeHash");

-- CreateIndex
CREATE UNIQUE INDEX "TvLogin_userCode_key" ON "TvLogin"("userCode");

-- CreateIndex
CREATE INDEX "TvLogin_expiresAt_idx" ON "TvLogin"("expiresAt");

-- AddForeignKey
ALTER TABLE "TvLogin" ADD CONSTRAINT "TvLogin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
