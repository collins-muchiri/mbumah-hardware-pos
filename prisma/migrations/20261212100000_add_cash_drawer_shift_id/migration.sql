-- Associate drawer movements with the exact cashier shift when known.
-- Existing rows are deliberately left NULL: a time-window backfill is unsafe
-- because two shifts at one store can overlap.
ALTER TABLE "cash_drawer_logs" ADD COLUMN "shiftId" TEXT;

CREATE INDEX "cash_drawer_logs_shiftId_createdAt_idx"
  ON "cash_drawer_logs"("shiftId", "createdAt");

ALTER TABLE "cash_drawer_logs"
  ADD CONSTRAINT "cash_drawer_logs_shiftId_fkey"
  FOREIGN KEY ("shiftId") REFERENCES "shifts"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
