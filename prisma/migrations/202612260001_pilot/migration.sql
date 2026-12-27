-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "OrderState" AS ENUM ('queued', 'processing', 'completed', 'failed');

-- CreateEnum
CREATE TYPE "EntryKind" AS ENUM ('grant', 'reserve', 'settle', 'refund');

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "alias" VARCHAR(32) NOT NULL,
    "inviteHash" TEXT,
    "inviteUntil" TIMESTAMPTZ,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "digest" TEXT NOT NULL,
    "accountId" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "ImageOrder" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "requestKey" UUID NOT NULL,
    "prompt" VARCHAR(1200) NOT NULL,
    "format" VARCHAR(5) NOT NULL,
    "cost" INTEGER NOT NULL,
    "status" "OrderState" NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lease" UUID,
    "leaseUntil" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMPTZ,

    CONSTRAINT "ImageOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CreditEntry" (
    "id" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "orderId" UUID,
    "kind" "EntryKind" NOT NULL,
    "available" INTEGER NOT NULL,
    "reserved" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CreditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_alias_key" ON "Account"("alias");

-- CreateIndex
CREATE UNIQUE INDEX "Account_inviteHash_key" ON "Account"("inviteHash");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_accountId_idx" ON "Session"("accountId");

-- CreateIndex
CREATE INDEX "ImageOrder_status_createdAt_id_idx" ON "ImageOrder"("status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "ImageOrder_accountId_createdAt_idx" ON "ImageOrder"("accountId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ImageOrder_accountId_requestKey_key" ON "ImageOrder"("accountId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "ImageOrder_accountId_id_key" ON "ImageOrder"("accountId", "id");

-- CreateIndex
CREATE INDEX "CreditEntry_accountId_createdAt_idx" ON "CreditEntry"("accountId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CreditEntry_orderId_kind_key" ON "CreditEntry"("orderId", "kind");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageOrder" ADD CONSTRAINT "ImageOrder_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditEntry" ADD CONSTRAINT "CreditEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CreditEntry" ADD CONSTRAINT "CreditEntry_accountId_orderId_fkey" FOREIGN KEY ("accountId", "orderId") REFERENCES "ImageOrder"("accountId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Além das chaves do Prisma, impor os invariantes do piloto no banco.
ALTER TABLE "ImageOrder" ADD CONSTRAINT "order_input" CHECK (
  "format" IN ('1:1','16:9','9:16') AND length(btrim("prompt")) > 0 AND cost > 0 AND attempts >= 0
), ADD CONSTRAINT "order_state" CHECK (
  ("status" = 'processing') = ("lease" IS NOT NULL) AND
  ("status" = 'processing') = ("leaseUntil" IS NOT NULL) AND
  ("status" IN ('completed','failed')) = ("finishedAt" IS NOT NULL)
);
CREATE UNIQUE INDEX "one_grant" ON "CreditEntry" ("accountId") WHERE kind='grant';
CREATE UNIQUE INDEX "one_outcome" ON "CreditEntry" ("orderId") WHERE kind IN ('settle','refund');
ALTER TABLE "CreditEntry" ADD CONSTRAINT "entry_shape" CHECK (
  (kind='grant' AND "orderId" IS NULL AND available > 0 AND reserved=0)
  OR ("orderId" IS NOT NULL AND (
    (kind='reserve' AND available < 0 AND reserved = -available) OR
    (kind='refund'  AND available > 0 AND reserved = -available) OR
    (kind='settle'  AND available = 0 AND reserved < 0)
  ))
);

CREATE FUNCTION reject_credit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Extrato de teste: somente inserções';
END;
$$;
CREATE TRIGGER immutable_entries BEFORE UPDATE OR DELETE OR TRUNCATE ON "CreditEntry"
FOR EACH STATEMENT EXECUTE FUNCTION reject_credit_mutation();
