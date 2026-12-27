-- Pedidos B continuam amostras. Numerar o histórico antes das novas entradas.
CREATE SEQUENCE "ImageOrder_ticket_seq";
ALTER TABLE "ImageOrder" ADD COLUMN ticket bigint,
  ADD COLUMN engine boolean NOT NULL DEFAULT false, ADD COLUMN executor text;
ALTER SEQUENCE "ImageOrder_ticket_seq" OWNED BY "ImageOrder".ticket;
WITH ranked AS (
  SELECT id, row_number() OVER (ORDER BY "createdAt",id) AS n FROM "ImageOrder"
)
UPDATE "ImageOrder" j SET ticket = ranked.n FROM ranked WHERE ranked.id = j.id;
SELECT setval('"ImageOrder_ticket_seq"', COALESCE(max(ticket),0)+1, false) FROM "ImageOrder";
ALTER TABLE "ImageOrder" ALTER COLUMN ticket SET NOT NULL,
  ALTER COLUMN ticket SET DEFAULT nextval('"ImageOrder_ticket_seq"'),
  ADD CONSTRAINT "engine_lease" CHECK ((engine AND status='processing') = (executor IS NOT NULL));
CREATE UNIQUE INDEX "ImageOrder_ticket_key" ON "ImageOrder"(ticket);
CREATE INDEX "ImageOrder_engine_ticket_idx" ON "ImageOrder"(engine,ticket)
  WHERE status IN ('queued','processing');
CREATE TABLE "PrivateImage" (
  "orderId" uuid PRIMARY KEY REFERENCES "ImageOrder"(id) ON DELETE CASCADE,
  png bytea NOT NULL CHECK (octet_length(png) BETWEEN 1 AND 4194304),
  digest char(64) NOT NULL
);
