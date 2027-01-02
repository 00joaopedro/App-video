ALTER TABLE "ImageOrder" ADD COLUMN "purgedAt" timestamptz;
CREATE INDEX "ImageOrder_retention" ON "ImageOrder"("finishedAt")
  WHERE "purgedAt" IS NULL AND status IN ('completed','failed');
