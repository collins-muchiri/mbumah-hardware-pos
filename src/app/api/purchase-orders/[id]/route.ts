// GET/PUT/DELETE /api/purchase-orders/[id]

import { type NextRequest } from 'next/server';
import { createHash } from 'node:crypto';
import { db } from '@/lib/db';
import { systemLog, withErrorBoundary } from '@/lib/logger';
import { LogSeverity, LogComponent } from '@/lib/types';
import { calculateWeightedAverageCost, recordGoodsReceiptEntry } from '@/lib/account-helper';
import { isP2002, isPostgres } from '@/lib/sequence';
import { requireStoreAccess, type AuthSession } from '@/lib/auth';
// v2.250.0: the gate's reader lives with the org wires' own (the auth
// module never exported it — the build caught the import's address).
import { hasFeaturePermission } from '@/lib/permissions';
import { getVatRatePercent } from '@/lib/vat-settings';
// v2.251.0 THE WALK'S WHEN — the branch strip learns the aisle's own
// cadence chip (the org drill's own voice since v2.250.0): the census's
// single-aisle read (one home) and the stored law (one reader — the
// band never re-derives the thresholds).
import { readCategoryBand, type CadenceBand } from '@/lib/cadence-band';
import { readCadenceLaw } from '@/lib/cadence-law';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function getPurchaseOrderHandler(
  _request: NextRequest,
  session: AuthSession,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params;

  const purchaseOrder = await db.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: true,
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              unitType: true,
              quantityInStock: true,
              costPrice: true,
            },
          },
        },
      },
      goodsReceipts: {
        orderBy: { receivedAt: 'desc' },
        include: {
          receivedBy: { select: { id: true, name: true } },
          lines: {
            include: {
              product: { select: { id: true, name: true, sku: true, unitType: true } },
            },
          },
        },
      },
      createdBy: { select: { id: true, name: true } },
      approvedBy: { select: { id: true, name: true } },
      receivedBy: { select: { id: true, name: true } },
      goodsReceipts: {
        include: { lines: true },
        orderBy: { receivedAt: 'desc' },
      },
      cancelledBy: { select: { id: true, name: true } },
      // v2.259.0 THE BRANCH'S DOOR — the order's own store rides the
      // detail wire (additive + optional): the birth strip's door speaks
      // the sheet's address with the store's name (the sheet and the
      // order share the store — the birth's own law), and the response's
      // spread carries it without a second mapping.
      store: { select: { id: true, name: true, code: true } },
      // v2.248.0 THE RESTOCK'S BIRTH — the detail face names the sheet a
      // PO was born from (additive + optional; a hand-raised PO reads
      // null and renders the silent absence). The aisle's name rides so
      // the strip speaks the walk order's address when the sheet wore one.
      originStockTake: {
        select: {
          id: true,
          status: true,
          closedAt: true,
          // v2.251.0: the aisle's id rides so the wire can read the
          // aisle's own band (the detail's single-aisle read — the name
          // alone could never ask the shelf when it was heard).
          walkAisle: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!purchaseOrder) {
    return Response.json(
      { success: false, error: 'Purchase order not found.' },
      { status: 404 }
    );
  }

  // v2.250.0 THE BRANCH'S GATE — the org detail wire has spoken this law
  // since v2.227.0; the branch document now answers the same truth. The
  // shillings (the header's three money fields, the lines' unitCost /
  // totalCost, the product's book cost) speak only past the cost gate —
  // null otherwise, the honest absence the faces render, never a hidden
  // zero and never a guessed number. Units, statuses and names stay
  // every viewer's own truth.
  const canViewCost = hasFeaturePermission(session.role, 'inventory.view.cost');

  // v2.251.0 THE WALK'S WHEN — the birth strip names the sheet's walk
  // order; now it also says WHEN that aisle was last heard, the variance
  // map's own four houses read the census's way (one aisle, one read;
  // a read that fails is no band — the chip's silence, never a guessed
  // house). The band is not a cost: it rides for every viewer. The law
  // and the band read ride the TENANT client — the stock-takes' own
  // pattern (the branch's floor answers for the branch's aisle).
  const walkCategoryId = purchaseOrder.originStockTake?.walkAisle?.id ?? null;
  let aisleBand: { band: CadenceBand; daysSince: number | null } | null = null;
  if (walkCategoryId) {
    const law = await readCadenceLaw(db);
    const band = await readCategoryBand(db, walkCategoryId, law, new Date());
    if (band) aisleBand = { band: band.band, daysSince: band.daysSince };
  }

  return Response.json({
    success: true,
    // v2.250.0: the gate's own flag rides the envelope (the org wire's
    // shape) — the faces branch on the truth the wire speaks.
    costGated: !canViewCost,
    data: {
      ...purchaseOrder,
      subTotal: canViewCost ? Number(purchaseOrder.subTotal) : null,
      taxAmount: canViewCost ? Number(purchaseOrder.taxAmount) : null,
      totalAmount: canViewCost ? Number(purchaseOrder.totalAmount) : null,
      items: purchaseOrder.items.map((it) => ({
        ...it,
        // v2.419.0 THE WIRE'S NUMBERS — quantity and receivedQty are
        // Prisma Decimals (JSON strings if they ride raw), and every
        // consumer's arithmetic ADDS them (the receive's pct, the
        // drill's progress): a string arrival makes `'12' + 0` concat —
        // a meter that clamps to a lying 100 on a short line. The org
        // wire has coerced its lines since birth; the branch wire now
        // answers the same truth (units are units — every viewer's).
        quantity: Number(it.quantity),
        receivedQty: Number(it.receivedQty),
        unitCost: canViewCost ? Number(it.unitCost) : null,
        totalCost: canViewCost ? Number(it.totalCost) : null,
        product: it.product
          ? { ...it.product, costPrice: canViewCost ? Number(it.product.costPrice) : null }
          : it.product,
      })),
      // GRN audit trail: one row per committed receipt, not just PO progress.
      // Costs stay behind the same inventory.view.cost permission gate.
      goodsReceipts: purchaseOrder.goodsReceipts.map((receipt) => ({
        ...receipt,
        grossAmount: canViewCost ? Number(receipt.grossAmount) : null,
        lines: receipt.lines.map((line) => ({
          ...line,
          quantityReceived: Number(line.quantityReceived),
          unitCost: canViewCost ? Number(line.unitCost) : null,
          totalCost: canViewCost ? Number(line.totalCost) : null,
        })),
      })),
      // v2.251.0: the aisle's band rides the birth's walk aisle (additive
      // + optional — a failed read answers null and the strip keeps its
      // today voice, the honest silence).
      originStockTake: purchaseOrder.originStockTake
        ? {
            ...purchaseOrder.originStockTake,
            walkAisle: purchaseOrder.originStockTake.walkAisle
              ? {
                  id: purchaseOrder.originStockTake.walkAisle.id,
                  name: purchaseOrder.originStockTake.walkAisle.name,
                  band: aisleBand?.band ?? null,
                  daysSince: aisleBand?.daysSince ?? null,
                }
              : purchaseOrder.originStockTake.walkAisle,
          }
        : purchaseOrder.originStockTake,
    },
  });
}

async function updatePurchaseOrderHandler(
  request: NextRequest,
  session: AuthSession,
  context: RouteContext,
): Promise<Response> {
  const { id } = await context.params;
  // v2.324.0 THE BODY'S DOOR — a body-less DELETE (or any empty /
  // malformed JSON body) used to ride straight into request.json()'s
  // SyntaxError and the error boundary answered a 500 for what is a
  // CLIENT mistake (the live QA burst proved it: DELETE without a body
  // answered 500 "Unexpected end of JSON input"). The door now reads
  // the body honestly: an empty or malformed body answers 400 with the
  // actions hint — the same voice the no-valid-action fallback below
  // speaks — so a mistake is a polite rejection, never a crash.
  // (THE BODY IS HONEST ABOUT ITS SHAPE.) The parsed shape keeps the
  // fields the handler dispatches on; anything else still falls through
  // to the 400 no-valid-action answer.
  let body: {
    status?: string;
    notes?: string;
    action?: string;
    receivedItems?: { itemId: string; receivedQty: number }[];
    receiptNotes?: string;
  } = {};
  try {
    body = await request.json();
  } catch {
    return Response.json(
      {
        success: false,
        error: 'Request body must be valid JSON (a body-less request cannot name its action).',
        hint: 'Use {"status": "..."} for a status change, {"action": "receive", "receivedItems": [...]} for a goods receipt, or {"action": "delete"} to delete.',
      },
      { status: 400 }
    );
  }

  const existing = await db.purchaseOrder.findUnique({
    where: { id },
    include: { items: true },
  });

  if (!existing) {
    return Response.json(
      { success: false, error: 'Purchase order not found.' },
      { status: 404 }
    );
  }

  // Status change (approve, send, confirm, cancel)
  if (body.status) {
    const validStatuses = ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'SENT', 'CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'];
    if (!validStatuses.includes(body.status)) {
      return Response.json(
        { success: false, error: 'Invalid status. Valid statuses: ' + validStatuses.join(', ') },
        { status: 400 }
      );
    }

    // Enforce status transition rules
    const statusTransitions: Record<string, string[]> = {
      DRAFT: ['PENDING_APPROVAL', 'CANCELLED'],
      PENDING_APPROVAL: ['APPROVED', 'DRAFT', 'CANCELLED'],
      APPROVED: ['SENT', 'CANCELLED'],
      SENT: ['CONFIRMED', 'CANCELLED'],
      CONFIRMED: ['PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'],
      PARTIALLY_RECEIVED: ['RECEIVED'],
      RECEIVED: [],
      CANCELLED: [],
    };

    const allowed = statusTransitions[existing.status] || [];
    if (!allowed.includes(body.status)) {
      return Response.json(
        { success: false, error: `Cannot transition from ${existing.status} to ${body.status}. Allowed: ${allowed.join(', ') || 'none'}` },
        { status: 400 }
      );
    }

    // F1-4: RECEIVED / PARTIALLY_RECEIVED are DERIVED states - they may only
    // be set by the goods-receipt flow (which records stock + journals). The
    // old plain status update allowed a phantom "RECEIVED" with zero goods.
    if (body.status === 'RECEIVED' || body.status === 'PARTIALLY_RECEIVED') {
      return Response.json(
        { success: false, error: 'RECEIVED / PARTIALLY_RECEIVED are set automatically by the goods-receipt flow.' },
        { status: 400 }
      );
    }

    // F1-4: a PO with real receipts cannot be cancelled - stock already moved.
    if (body.status === 'CANCELLED' && existing.items.some((i) => Number(i.receivedQty) > 0)) {
      return Response.json(
        { success: false, error: 'Cannot cancel a purchase order with received items. Process a return-to-supplier instead.' },
        { status: 400 }
      );
    }

    // F1-3 (SoD): approval and cancellation are management actions - clerks
    // can create and receive, but approving/cancelling needs a manager role.
    const managerRoles = ['SUPER_ADMIN', 'STORE_OWNER', 'BRANCH_MANAGER'];
    if (['APPROVED', 'CANCELLED'].includes(body.status) && !managerRoles.includes(session.role)) {
      return Response.json(
        { success: false, error: 'Only managers can approve or cancel purchase orders.' },
        { status: 403 }
      );
    }

    // Build update data
    const updateData: Record<string, unknown> = {
      status: body.status,
      notes: body.notes || existing.notes,
    };

    // F1-3 (SYS-2): approval/cancellation identity from the SESSION - the
    // body-supplied IDs allowed anyone to sign approvals as the owner.
    if (body.status === 'APPROVED') {
      updateData.approvedById = session.userId;
      updateData.approvedAt = new Date();
    }

    if (body.status === 'CANCELLED') {
      updateData.cancelledById = session.userId;
      updateData.cancelledAt = new Date();
    }

    const purchaseOrder = await db.purchaseOrder.update({
      where: { id },
      data: updateData,
      include: {
        supplier: { select: { id: true, name: true } },
        items: { include: { product: { select: { id: true, name: true, sku: true } } } },
        createdBy: { select: { id: true, name: true } },
        approvedBy: { select: { id: true, name: true } },
      },
    });

    await systemLog({
      action: 'PURCHASE_ORDER_STATUS_UPDATED',
      component: LogComponent.INVENTORY,
      severity: LogSeverity.INFO,
      message: `Purchase Order ${existing.poNumber} status changed to ${body.status}`,
      storeId: existing.storeId,
      metadata: { poId: id, poNumber: existing.poNumber, newStatus: body.status, previousStatus: existing.status },
    });

    return Response.json({ success: true, data: purchaseOrder });
  }

  // Receive items (Goods Receipt Note). The Idempotency-Key is generated
  // by the receiving screen and kept stable for retries of the same submission.
  if (body.action === 'receive') {
    const idempotencyKey = request.headers.get('Idempotency-Key')?.trim() ?? '';
    if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
      return Response.json(
        { success: false, error: 'A valid Idempotency-Key header (16-128 characters) is required for goods receipts.' },
        { status: 400 },
      );
    }

    if (!Array.isArray(body.receivedItems) || body.receivedItems.length === 0) {
      return Response.json(
        { success: false, error: 'At least one goods-receipt line is required.' },
        { status: 400 },
      );
    }

    const receivedItems: { itemId: string; receivedQty: number }[] = [];
    const seenItemIds = new Set<string>();
    for (const line of body.receivedItems) {
      const itemId = typeof line?.itemId === 'string' ? line.itemId.trim() : '';
      const receivedQty = Number(line?.receivedQty);
      if (!itemId || !Number.isFinite(receivedQty) || receivedQty <= 0) {
        return Response.json(
          { success: false, error: 'Every goods-receipt line requires an item ID and a finite positive quantity.' },
          { status: 400 },
        );
      }
      if (seenItemIds.has(itemId)) {
        return Response.json(
          { success: false, error: `Purchase-order item ${itemId} appears more than once. Combine its quantity into one line.` },
          { status: 400 },
        );
      }
      seenItemIds.add(itemId);
      if (!existing.items.some((item) => item.id === itemId)) {
        return Response.json(
          { success: false, error: 'A goods-receipt line does not belong to this purchase order.' },
          { status: 400 },
        );
      }
      receivedItems.push({ itemId, receivedQty });
    }

    const canonicalLines = [...receivedItems]
      .sort((a, b) => a.itemId.localeCompare(b.itemId))
      .map((line) => ({ itemId: line.itemId, receivedQty: line.receivedQty }));
    const requestHash = createHash('sha256')
      .update(JSON.stringify({ purchaseOrderId: id, lines: canonicalLines }))
      .digest('hex');

    // Idempotency lookup happens before PO status/outstanding checks so that a
    // valid retry after a successful full receipt still returns the original
    // GRN rather than failing because the PO is now RECEIVED.
    const priorReceipt = await db.goodsReceipt.findUnique({
      where: {
        storeId_idempotencyKey: {
          storeId: existing.storeId,
          idempotencyKey,
        },
      },
      include: { lines: true },
    });
    if (priorReceipt) {
      if (priorReceipt.purchaseOrderId !== id || priorReceipt.requestHash !== requestHash) {
        return Response.json(
          { success: false, error: 'This Idempotency-Key was already used for a different purchase order or receipt payload.' },
          { status: 409 },
        );
      }
      const replayOrder = await db.purchaseOrder.findUnique({
        where: { id },
        include: {
          supplier: { select: { id: true, name: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true, unitType: true } } } },
          createdBy: { select: { id: true, name: true } },
          approvedBy: { select: { id: true, name: true } },
          receivedBy: { select: { id: true, name: true } },
        },
      });
      return Response.json({
        success: true,
        idempotentReplay: true,
        data: replayOrder,
        goodsReceipt: priorReceipt,
      });
    }

    if (existing.status === 'CANCELLED') {
      return Response.json(
        { success: false, error: 'Cannot receive items for a cancelled purchase order.' },
        { status: 400 },
      );
    }

    if (existing.status !== 'CONFIRMED' && existing.status !== 'PARTIALLY_RECEIVED') {
      return Response.json(
        { success: false, error: 'Can only receive items for CONFIRMED or PARTIALLY_RECEIVED orders.' },
        { status: 400 },
      );
    }

    for (const recv of receivedItems) {
      const item = existing.items.find((candidate) => candidate.id === recv.itemId);
      if (!item) continue;
      const outstanding = Number(item.quantity) - Number(item.receivedQty);
      if (recv.receivedQty > outstanding) {
        return Response.json(
          { success: false, error: `Cannot receive more than the outstanding quantity for ${item.productName}. Remaining: ${outstanding}, attempting: ${recv.receivedQty}.` },
          { status: 400 },
        );
      }
    }

    const receivedById = session.userId;
    let receivedGrossValue = 0;

    let result: {
      purchaseOrder: NonNullable<Awaited<ReturnType<typeof db.purchaseOrder.findUnique>>>;
      goodsReceipt: { id: string; lines: unknown[] } | null;
    };

    try {
      result = await db.$transaction(async (tx) => {
        const goodsReceipt = await tx.goodsReceipt.create({
          data: {
            storeId: existing.storeId,
            purchaseOrderId: existing.id,
            receivedById,
            idempotencyKey,
            requestHash,
            notes: body.receiptNotes || null,
          },
        });

        for (const recv of receivedItems) {
          const item = existing.items.find((candidate) => candidate.id === recv.itemId);
          if (!item) {
            throw new Error('A goods-receipt line no longer belongs to this purchase order.');
          }

          // Optimistic compare-and-swap protects the cumulative PO quantity.
          // Receipt creation, quantity claim, stock/WAC, warehouse, line,
          // movement and journal are one database transaction.
          let current = item;
          let claimed = await tx.purchaseOrderItem.updateMany({
            where: { id: recv.itemId, receivedQty: current.receivedQty },
            data: { receivedQty: { increment: recv.receivedQty } },
          });
          if (claimed.count === 0) {
            current = (await tx.purchaseOrderItem.findUnique({ where: { id: recv.itemId } })) ?? item;
            if (Number(current.receivedQty) + recv.receivedQty > Number(current.quantity)) {
              throw new Error(`Cannot receive more than ordered for item ${item.productName}. Ordered: ${current.quantity}, Already received: ${current.receivedQty}, Attempting: ${recv.receivedQty}`);
            }
            claimed = await tx.purchaseOrderItem.updateMany({
              where: { id: recv.itemId, receivedQty: current.receivedQty },
              data: { receivedQty: { increment: recv.receivedQty } },
            });
            if (claimed.count === 0) {
              throw Object.assign(
                new Error(`Concurrent goods receipt detected for ${item.productName}. Retry.`),
                { statusCode: 409 },
              );
            }
          }

          const baseReceivedQty = Number(current.receivedQty);
          const newReceivedQty = baseReceivedQty + recv.receivedQty;
          if (newReceivedQty > Number(current.quantity)) {
            throw new Error(`Cannot receive more than ordered for item ${item.productName}. Ordered: ${current.quantity}, Already received: ${baseReceivedQty}, Attempting: ${recv.receivedQty}`);
          }

          const lineTotal = recv.receivedQty * Number(item.unitCost);
          receivedGrossValue += lineTotal;

          // On PostgreSQL the quantity increment and WAC recompute happen in
          // one statement; SQLite's test profile retains the single-writer path.
          if (isPostgres()) {
            await tx.$executeRaw`
              UPDATE "products" SET
                "quantityInStock" = "quantityInStock" + ${recv.receivedQty},
                "costPrice" = CASE
                  WHEN ("quantityInStock" + ${recv.receivedQty}) > 0
                  THEN (("quantityInStock" * "costPrice") + (${recv.receivedQty} * ${Number(item.unitCost)}::float8))
                       / ("quantityInStock" + ${recv.receivedQty})
                  ELSE "costPrice"
                END
              WHERE "id" = ${item.productId}
            `;
          } else {
            const productBefore = await tx.product.findUnique({
              where: { id: item.productId },
              select: { quantityInStock: true, costPrice: true, name: true, sku: true },
            });
            if (!productBefore) {
              throw new Error(`Product ${item.productId} not found during GRN receive.`);
            }
            const wac = calculateWeightedAverageCost({
              currentStock: Number(productBefore.quantityInStock),
              currentWac: Number(productBefore.costPrice),
              incomingStock: recv.receivedQty,
              incomingUnitCost: Number(item.unitCost),
            });
            await tx.product.update({
              where: { id: item.productId },
              data: {
                quantityInStock: { increment: recv.receivedQty },
                costPrice: wac.newWac,
              },
            });
          }

          const warehouseStock = await tx.warehouseStock.findUnique({
            where: {
              storeId_productId_warehouse: {
                storeId: existing.storeId,
                productId: item.productId,
                warehouse: 'RECEIVING',
              },
            },
          });
          if (warehouseStock) {
            await tx.warehouseStock.update({
              where: { id: warehouseStock.id },
              data: { quantity: { increment: recv.receivedQty } },
            });
          } else {
            await tx.warehouseStock.create({
              data: {
                storeId: existing.storeId,
                productId: item.productId,
                warehouse: 'RECEIVING',
                quantity: recv.receivedQty,
              },
            });
          }

          await tx.goodsReceiptLine.create({
            data: {
              goodsReceiptId: goodsReceipt.id,
              purchaseOrderItemId: item.id,
              productId: item.productId,
              quantityReceived: recv.receivedQty,
              unitCost: item.unitCost,
              totalCost: lineTotal,
            },
          });

          await tx.stockMovement.create({
            data: {
              idempotencyKey: `grn:${goodsReceipt.id}:${item.id}`,
              storeId: existing.storeId,
              productId: item.productId,
              movementType: 'PURCHASE',
              quantity: recv.receivedQty,
              referenceType: 'GOODS_RECEIPT',
              referenceId: goodsReceipt.id,
              performedBy: receivedById,
              notes: `Received on GRN ${goodsReceipt.id} for PO ${existing.poNumber}`,
            },
          });
        }

        await tx.goodsReceipt.update({
          where: { id: goodsReceipt.id },
          data: { grossAmount: receivedGrossValue },
        });

        if (receivedGrossValue > 0) {
          const store = await tx.store.findUnique({
            where: { id: existing.storeId },
            select: { organizationId: true },
          });
          const grnVatRate = await getVatRatePercent();
          await recordGoodsReceiptEntry(tx, {
            organizationId: store?.organizationId || 'org_mbumah',
            storeId: existing.storeId,
            poId: existing.id,
            goodsReceiptId: goodsReceipt.id,
            poNumber: existing.poNumber,
            grossAmount: receivedGrossValue,
            vatRate: grnVatRate,
            receivedById,
          });
        }

        const allItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: id },
        });
        const allReceived = allItems.every((item) => Number(item.receivedQty) >= Number(item.quantity));
        const anyReceived = allItems.some((item) => Number(item.receivedQty) > 0);
        let newStatus = existing.status;
        if (allReceived) newStatus = 'RECEIVED';
        else if (anyReceived) newStatus = 'PARTIALLY_RECEIVED';

        const updatePayload: Record<string, unknown> = { status: newStatus };
        if (allReceived) {
          updatePayload.receivedById = receivedById;
          updatePayload.receivedAt = new Date();
        }
        await tx.purchaseOrder.update({ where: { id }, data: updatePayload });

        const purchaseOrder = await tx.purchaseOrder.findUnique({
          where: { id },
          include: {
            supplier: { select: { id: true, name: true } },
            items: { include: { product: { select: { id: true, name: true, sku: true, unitType: true } } } },
            createdBy: { select: { id: true, name: true } },
            approvedBy: { select: { id: true, name: true } },
            receivedBy: { select: { id: true, name: true } },
          },
        });
        const receipt = await tx.goodsReceipt.findUnique({
          where: { id: goodsReceipt.id },
          include: { lines: true },
        });
        if (!purchaseOrder) throw new Error('Purchase order disappeared during goods receipt.');
        return { purchaseOrder, goodsReceipt: receipt };
      });
    } catch (error) {
      // A simultaneous retry may win the unique tenant/key constraint while
      // this request is processing. Re-read the committed receipt and return
      // it only when both PO and immutable request hash match.
      if (isP2002(error)) {
        const replay = await db.goodsReceipt.findUnique({
          where: {
            storeId_idempotencyKey: {
              storeId: existing.storeId,
              idempotencyKey,
            },
          },
          include: { lines: true },
        });
        if (replay) {
          if (replay.purchaseOrderId !== id || replay.requestHash !== requestHash) {
            return Response.json(
              { success: false, error: 'This Idempotency-Key was already used for a different purchase order or receipt payload.' },
              { status: 409 },
            );
          }
          const replayOrder = await db.purchaseOrder.findUnique({
            where: { id },
            include: {
              supplier: { select: { id: true, name: true } },
              items: { include: { product: { select: { id: true, name: true, sku: true, unitType: true } } } },
              createdBy: { select: { id: true, name: true } },
              approvedBy: { select: { id: true, name: true } },
              receivedBy: { select: { id: true, name: true } },
            },
          });
          return Response.json({
            success: true,
            idempotentReplay: true,
            data: replayOrder,
            goodsReceipt: replay,
          });
        }
      }
      throw error;
    }

    await systemLog({
      action: 'PURCHASE_ORDER_ITEMS_RECEIVED',
      component: LogComponent.INVENTORY,
      severity: LogSeverity.INFO,
      message: `Items received for Purchase Order ${existing.poNumber}`,
      storeId: existing.storeId,
      metadata: {
        poId: id,
        poNumber: existing.poNumber,
        goodsReceiptId: result.goodsReceipt?.id,
        idempotencyKey,
        receivedCount: receivedItems.length,
      },
    });

    return Response.json({
      success: true,
      data: result.purchaseOrder,
      goodsReceipt: result.goodsReceipt,
    });
  }

  // Delete (only DRAFT or CANCELLED)
  if (body.action === 'delete') {
    if (existing.status !== 'DRAFT' && existing.status !== 'CANCELLED') {
      return Response.json(
        { success: false, error: 'Can only delete DRAFT or CANCELLED purchase orders.' },
        { status: 400 }
      );
    }

    // F1-4: a cancelled PO with receipts must NOT be deleted - the cascade
    // would orphan the StockMovements (and, once posted, the GRN journals)
    // that reference it, destroying inventory traceability.
    if (existing.items.some((i) => Number(i.receivedQty) > 0)) {
      return Response.json(
        { success: false, error: 'Cannot delete a purchase order with received items (stock movements exist).' },
        { status: 400 }
      );
    }

    await db.purchaseOrder.delete({ where: { id } });

    await systemLog({
      action: 'PURCHASE_ORDER_DELETED',
      component: LogComponent.INVENTORY,
      severity: LogSeverity.INFO,
      message: `Purchase Order ${existing.poNumber} deleted`,
      storeId: existing.storeId,
      metadata: { poId: id, poNumber: existing.poNumber },
    });

    return Response.json({ success: true, data: { id, deleted: true } });
  }

  return Response.json(
    { success: false, error: 'No valid action specified. Use "status", "action: receive", or "action: delete".' },
    { status: 400 }
  );
}

export const GET = withErrorBoundary(
  requireStoreAccess(getPurchaseOrderHandler),
  'PURCHASE_ORDER_DETAIL',
);
export const PUT = withErrorBoundary(
  requireStoreAccess(updatePurchaseOrderHandler),
  'PURCHASE_ORDER_UPDATE',
);
export const DELETE = withErrorBoundary(
  requireStoreAccess(updatePurchaseOrderHandler),
  'PURCHASE_ORDER_DELETE',
);
