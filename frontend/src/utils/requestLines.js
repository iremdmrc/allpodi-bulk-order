/**
 * One request can hold several colour lines. Each line has its own quantity
 * and, for apparel, its own size split. The 15-piece minimum applies to the
 * request total, and a colour may appear only once.
 */
import { BULK_MIN_TOTAL } from "./bulkRules";

/** Splits a total across the sizes as evenly as whole pieces allow. */
export function evenSplit(total, labels) {
  if (!labels.length) return {};
  const base = Math.floor(total / labels.length);
  const extra = total - base * labels.length;
  return Object.fromEntries(labels.map((label, index) => [label, base + (index < extra ? 1 : 0)]));
}

/** Sum of the pieces across every line. */
export function lineTotal(lines) {
  return lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
}

/** Sum of a size payload such as { S: 3, M: 2 }. */
export function sumSizes(sizes) {
  return Object.values(sizes || {}).reduce((sum, count) => sum + (Number(count) || 0), 0);
}

/**
 * Returns the first problem with the lines, or null when the request can be
 * sent. Messages are written for the customer.
 */
export function validateRequestLines(lines, { minTotal = BULK_MIN_TOTAL } = {}) {
  if (!lines.length) return "Add at least one colour to the request.";

  const total = lineTotal(lines);
  if (total < minTotal) {
    return `Minimum order is ${minTotal} pieces in total (currently ${total}).`;
  }

  const keys = lines.map((line) => line.colorKey);
  if (new Set(keys).size !== keys.length) {
    return "Each colour can appear only once in a request. Change or remove the duplicate colour.";
  }

  const badSplit = lines.find((line) => line.sizes && sumSizes(line.sizes) !== line.quantity);
  if (badSplit) {
    return `Split the ${badSplit.quantity} pieces across the sizes first (${sumSizes(badSplit.sizes)} assigned).`;
  }

  return null;
}
