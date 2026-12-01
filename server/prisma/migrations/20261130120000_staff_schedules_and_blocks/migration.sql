CREATE TABLE "staff_time_blocks" (
    "id" UUID NOT NULL,
    "specialist_id" UUID NOT NULL,
    "start_time" TIMESTAMPTZ NOT NULL,
    "end_time" TIMESTAMPTZ NOT NULL,
    "reason" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "staff_time_blocks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "staff_time_blocks_specialist_id_start_time_end_time_idx"
ON "staff_time_blocks"("specialist_id", "start_time", "end_time");

ALTER TABLE "staff_time_blocks" ADD CONSTRAINT "staff_time_blocks_specialist_id_fkey"
FOREIGN KEY ("specialist_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
