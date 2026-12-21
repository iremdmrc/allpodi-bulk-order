/**
 * Apparel size order for display: letter sizes from smallest to largest, then
 * numeric sizes, then anything unknown alphabetically. Stored size maps come
 * back from Postgres (JSONB) in key-length order, so `M` could sort before `S`
 * unless display code sorts them again.
 */
const LETTER_SIZES = ["XXXS", "XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL", "4XL", "5XL"];

function sizeRank(label) {
  const text = String(label).trim().toUpperCase();
  const index = LETTER_SIZES.indexOf(text);
  if (index >= 0) return index;
  const numeric = Number(text);
  if (text !== "" && Number.isFinite(numeric)) return 100 + numeric;
  return 1000;
}

function compareSizes(a, b) {
  const rank = sizeRank(a) - sizeRank(b);
  return rank !== 0 ? rank : String(a).localeCompare(String(b));
}

module.exports = { LETTER_SIZES, compareSizes };
