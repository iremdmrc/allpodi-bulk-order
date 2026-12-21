/**
 * Bulk order rules for RFQ intake. A request's total piece count, summed
 * across every item, must reach BULK_MIN_TOTAL. Per-product MOQ is a
 * separate catalogue value and does not replace this minimum.
 */
const ApiError = require("../utils/ApiError");

const BULK_MIN_TOTAL = 15;

function totalQuantity(items) {
  return items.reduce(
    (sum, item) => sum + (Number.isFinite(item.quantity) ? item.quantity : 0),
    0,
  );
}

function assertBulkMinimum(items) {
  const total = totalQuantity(items);
  if (total < BULK_MIN_TOTAL) {
    throw ApiError.badRequest(
      `Total quantity must be at least ${BULK_MIN_TOTAL} pieces (currently ${total}).`,
    );
  }
  return total;
}

module.exports = { BULK_MIN_TOTAL, totalQuantity, assertBulkMinimum };
