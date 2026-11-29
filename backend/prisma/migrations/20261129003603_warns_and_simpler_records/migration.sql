-- CreateEnum
CREATE TYPE "WarnType" AS ENUM ('INATTIVITA');

-- AlterTable
ALTER TABLE "kill_records" DROP COLUMN "notes",
DROP COLUMN "targetName";

-- AlterTable
ALTER TABLE "motives" DROP COLUMN "description";

-- CreateTable
CREATE TABLE "warns" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "WarnType" NOT NULL DEFAULT 'INATTIVITA',
    "issuedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,

    CONSTRAINT "warns_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "warns_userId_revokedAt_idx" ON "warns"("userId", "revokedAt");

-- AddForeignKey
ALTER TABLE "warns" ADD CONSTRAINT "warns_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warns" ADD CONSTRAINT "warns_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warns" ADD CONSTRAINT "warns_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

