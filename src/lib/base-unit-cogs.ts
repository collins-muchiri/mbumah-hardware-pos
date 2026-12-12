import Decimal from 'decimal.js';

export type CostNumeric = number | string | Decimal;

function decimal(value: CostNumeric, label: string): Decimal {
  const result = new Decimal(value);
  if (!result.isFinite()) {
    throw new Error(`${label} must be a finite number.`);
  }
  return result;
}

/**
 * Convert a selling-unit quantity to the base-unit quantity used by stock
 * and the Product.costPrice weighted-average cost. A non-positive or invalid
 * conversion factor follows the checkout stock-claim fallback of 1.
 */
export function calculateBaseQuantity(
  sellingQuantity: CostNumeric,
  conversionFactor: CostNumeric,
): number {
  const quantity = decimal(sellingQuantity, 'sellingQuantity');
  let factor: Decimal;
  try {
    factor = new Decimal(conversionFactor);
  } catch {
    factor = new Decimal(1);
  }
  if (quantity.lt(0)) throw new Error('sellingQuantity cannot be negative.');
  const safeFactor = factor.isFinite() && factor.gt(0) ? factor : new Decimal(1);
  return quantity.mul(safeFactor).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();
}

/**
 * Prorate an original sale line's immutable base quantity for a partial
 * refund. This deliberately does not read the live Product.conversionFactor:
 * the factor may have changed since the sale.
 */
export function prorateBaseQuantity(
  originalBaseQuantity: CostNumeric,
  originalSellingQuantity: CostNumeric,
  refundedSellingQuantity: CostNumeric,
): number {
  const base = decimal(originalBaseQuantity, 'originalBaseQuantity');
  const sold = decimal(originalSellingQuantity, 'originalSellingQuantity');
  const refund = decimal(refundedSellingQuantity, 'refundedSellingQuantity');
  if (base.lt(0) || sold.lte(0) || refund.lt(0)) {
    throw new Error('Base quantity and refund quantities must be non-negative, with sold quantity greater than zero.');
  }
  return base.mul(refund).div(sold)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    .toNumber();
}

/**
 * Return the unrefunded base quantity after earlier refund tranches. Used by
 * the final tranche to absorb any prior four-decimal proration residual.
 */
export function remainingBaseQuantity(
  originalBaseQuantity: CostNumeric,
  previouslyRefundedBaseQuantity: CostNumeric,
): number {
  const original = decimal(originalBaseQuantity, 'originalBaseQuantity');
  const refunded = decimal(previouslyRefundedBaseQuantity, 'previouslyRefundedBaseQuantity');
  const remaining = original.minus(refunded);
  if (original.lt(0) || refunded.lt(0) || remaining.lt(0)) {
    throw new Error('Previously refunded base quantity cannot exceed the original base quantity.');
  }
  return remaining.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toNumber();
}

/** COGS is always unit cost in BASE units × quantity in BASE units. */
export function calculateBaseUnitCogs(
  costPerBaseUnit: CostNumeric,
  baseQuantity: CostNumeric,
): number {
  const cost = decimal(costPerBaseUnit, 'costPerBaseUnit');
  const quantity = decimal(baseQuantity, 'baseQuantity');
  if (cost.lt(0) || quantity.lt(0)) throw new Error('COGS inputs cannot be negative.');
  return cost.mul(quantity).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
}
