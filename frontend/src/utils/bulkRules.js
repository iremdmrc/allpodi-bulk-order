/**
 * Bulk order rules shared by the studio and the product quote. A request's
 * total pieces must reach BULK_MIN_TOTAL. A product's MOQ is a separate
 * per-product value; the stricter of the two applies.
 */
export const BULK_MIN_TOTAL = 15;

export function minOrderQuantity(moq) {
  return Math.max(Number(moq) || 1, BULK_MIN_TOTAL);
}
