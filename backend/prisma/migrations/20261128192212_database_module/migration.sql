-- CreateEnum
CREATE TYPE "MotiveSeverity" AS ENUM ('LIEVE', 'AGGRAVANTE', 'GRAVE');

-- CreateEnum
CREATE TYPE "ActionKind" AS ENUM ('ABBATTIMENTO', 'RAPIMENTO', 'ALTRO');

-- CreateEnum
CREATE TYPE "ActionStatus" AS ENUM ('DA_VALUTARE', 'IN_ESECUZIONE', 'APPROVATA', 'ANNULLATA');

-- AlterEnum
ALTER TYPE "NotificationKind" ADD VALUE 'DATABASE';

-- CreateTable
CREATE TABLE "motives" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "targetNickname" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "targetUuid" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "severity" "MotiveSeverity" NOT NULL,
    "videoUrl" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "takenById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "motives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kill_records" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" "ActionKind" NOT NULL DEFAULT 'ABBATTIMENTO',
    "status" "ActionStatus" NOT NULL DEFAULT 'DA_VALUTARE',
    "targetNickname" TEXT NOT NULL,
    "targetKey" TEXT NOT NULL,
    "targetUuid" TEXT,
    "targetName" TEXT,
    "forumUrl" TEXT,
    "notes" TEXT,
    "executedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "kill_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kill_record_participants" (
    "killRecordId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,

    CONSTRAINT "kill_record_participants_pkey" PRIMARY KEY ("killRecordId","userId")
);

-- CreateTable
CREATE TABLE "kill_record_motives" (
    "killRecordId" TEXT NOT NULL,
    "motiveId" TEXT NOT NULL,

    CONSTRAINT "kill_record_motives_pkey" PRIMARY KEY ("killRecordId","motiveId")
);

-- CreateTable
CREATE TABLE "kill_status_changes" (
    "id" TEXT NOT NULL,
    "killRecordId" TEXT NOT NULL,
    "fromStatus" "ActionStatus",
    "toStatus" "ActionStatus" NOT NULL,
    "note" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kill_status_changes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_folders" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parentId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_folders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "folderId" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "audienceRank" INTEGER,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "motives_number_key" ON "motives"("number");

-- CreateIndex
CREATE INDEX "motives_targetKey_deletedAt_idx" ON "motives"("targetKey", "deletedAt");

-- CreateIndex
CREATE INDEX "motives_targetUuid_idx" ON "motives"("targetUuid");

-- CreateIndex
CREATE INDEX "motives_deletedAt_occurredAt_idx" ON "motives"("deletedAt", "occurredAt");

-- CreateIndex
CREATE INDEX "motives_takenById_idx" ON "motives"("takenById");

-- CreateIndex
CREATE UNIQUE INDEX "kill_records_number_key" ON "kill_records"("number");

-- CreateIndex
CREATE INDEX "kill_records_deletedAt_status_createdAt_idx" ON "kill_records"("deletedAt", "status", "createdAt");

-- CreateIndex
CREATE INDEX "kill_records_targetKey_idx" ON "kill_records"("targetKey");

-- CreateIndex
CREATE INDEX "kill_record_participants_userId_idx" ON "kill_record_participants"("userId");

-- CreateIndex
CREATE INDEX "kill_record_motives_motiveId_idx" ON "kill_record_motives"("motiveId");

-- CreateIndex
CREATE INDEX "kill_status_changes_killRecordId_createdAt_idx" ON "kill_status_changes"("killRecordId", "createdAt");

-- CreateIndex
CREATE INDEX "document_folders_parentId_name_idx" ON "document_folders"("parentId", "name");

-- CreateIndex
CREATE INDEX "documents_folderId_deletedAt_idx" ON "documents"("folderId", "deletedAt");

-- CreateIndex
CREATE INDEX "documents_deletedAt_updatedAt_idx" ON "documents"("deletedAt", "updatedAt");

-- AddForeignKey
ALTER TABLE "motives" ADD CONSTRAINT "motives_takenById_fkey" FOREIGN KEY ("takenById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motives" ADD CONSTRAINT "motives_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motives" ADD CONSTRAINT "motives_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_records" ADD CONSTRAINT "kill_records_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_records" ADD CONSTRAINT "kill_records_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_records" ADD CONSTRAINT "kill_records_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_record_participants" ADD CONSTRAINT "kill_record_participants_killRecordId_fkey" FOREIGN KEY ("killRecordId") REFERENCES "kill_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_record_participants" ADD CONSTRAINT "kill_record_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_record_motives" ADD CONSTRAINT "kill_record_motives_killRecordId_fkey" FOREIGN KEY ("killRecordId") REFERENCES "kill_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_record_motives" ADD CONSTRAINT "kill_record_motives_motiveId_fkey" FOREIGN KEY ("motiveId") REFERENCES "motives"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_status_changes" ADD CONSTRAINT "kill_status_changes_killRecordId_fkey" FOREIGN KEY ("killRecordId") REFERENCES "kill_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kill_status_changes" ADD CONSTRAINT "kill_status_changes_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_folders" ADD CONSTRAINT "document_folders_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "document_folders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_folders" ADD CONSTRAINT "document_folders_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "document_folders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
