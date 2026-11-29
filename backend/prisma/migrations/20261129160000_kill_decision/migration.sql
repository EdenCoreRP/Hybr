-- The staff's decision message on the forum topic, as read by the extension.
ALTER TABLE "kill_records" ADD COLUMN "decisionOutcome" "ActionStatus";
ALTER TABLE "kill_records" ADD COLUMN "decisionAuthor" VARCHAR(64);
ALTER TABLE "kill_records" ADD COLUMN "decisionRole" VARCHAR(64);
ALTER TABLE "kill_records" ADD COLUMN "decisionText" TEXT;
ALTER TABLE "kill_records" ADD COLUMN "decisionAt" TIMESTAMP(3);
ALTER TABLE "kill_records" ADD COLUMN "decisionUrl" TEXT;
