ALTER TABLE "appointments" ADD COLUMN "auto_completed_at" TIMESTAMPTZ;

CREATE INDEX "appointments_status_end_time_idx" ON "appointments"("status", "end_time");
