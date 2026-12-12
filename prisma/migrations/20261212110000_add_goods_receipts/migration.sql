-- Durable GRN identity and line snapshots for idempotent goods receipt posting.
CREATE TABLE "goods_receipts" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "purchaseOrderId" TEXT NOT NULL,
    "receivedById" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "grossAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "goods_receipt_lines" (
    "id" TEXT NOT NULL,
    "goodsReceiptId" TEXT NOT NULL,
    "purchaseOrderItemId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantityReceived" DECIMAL(65,30) NOT NULL,
    "unitCost" DECIMAL(65,30) NOT NULL,
    "totalCost" DECIMAL(65,30) NOT NULL,
    CONSTRAINT "goods_receipt_lines_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "goods_receipts_storeId_idempotencyKey_key"
  ON "goods_receipts"("storeId", "idempotencyKey");
CREATE INDEX "goods_receipts_purchaseOrderId_receivedAt_idx"
  ON "goods_receipts"("purchaseOrderId", "receivedAt");
CREATE INDEX "goods_receipts_receivedById_idx"
  ON "goods_receipts"("receivedById");
CREATE UNIQUE INDEX "goods_receipt_lines_goodsReceiptId_purchaseOrderItemId_key"
  ON "goods_receipt_lines"("goodsReceiptId", "purchaseOrderItemId");
CREATE INDEX "goods_receipt_lines_purchaseOrderItemId_idx"
  ON "goods_receipt_lines"("purchaseOrderItemId");
CREATE INDEX "goods_receipt_lines_productId_idx"
  ON "goods_receipt_lines"("productId");

ALTER TABLE "stock_movements" ADD COLUMN "referenceType" TEXT;

ALTER TABLE "goods_receipts"
  ADD CONSTRAINT "goods_receipts_storeId_fkey"
  FOREIGN KEY ("storeId") REFERENCES "stores"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "goods_receipts"
  ADD CONSTRAINT "goods_receipts_purchaseOrderId_fkey"
  FOREIGN KEY ("purchaseOrderId") REFERENCES "purchase_orders"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipts"
  ADD CONSTRAINT "goods_receipts_receivedById_fkey"
  FOREIGN KEY ("receivedById") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "goods_receipt_lines"
  ADD CONSTRAINT "goods_receipt_lines_goodsReceiptId_fkey"
  FOREIGN KEY ("goodsReceiptId") REFERENCES "goods_receipts"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "goods_receipt_lines"
  ADD CONSTRAINT "goods_receipt_lines_purchaseOrderItemId_fkey"
  FOREIGN KEY ("purchaseOrderItemId") REFERENCES "purchase_order_items"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "goods_receipt_lines"
  ADD CONSTRAINT "goods_receipt_lines_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "products"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
