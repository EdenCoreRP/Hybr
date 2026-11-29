-- Deadline of a request in esecuzione.
ALTER TABLE "kill_records" ADD COLUMN "expiresAt" TIMESTAMP(3);
CREATE INDEX "kill_records_status_expiresAt_idx" ON "kill_records"("status", "expiresAt");
