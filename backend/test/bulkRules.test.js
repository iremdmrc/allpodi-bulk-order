const test = require("node:test");
const assert = require("node:assert/strict");
const { BULK_MIN_TOTAL, totalQuantity, assertBulkMinimum } = require("../src/services/bulkRules");

test("BULK_MIN_TOTAL is 15", () => {
  assert.equal(BULK_MIN_TOTAL, 15);
});

test("totalQuantity sums quantities across items", () => {
  assert.equal(totalQuantity([{ quantity: 5 }, { quantity: 10 }]), 15);
});

test("totalQuantity treats missing quantities as zero", () => {
  assert.equal(totalQuantity([{ quantity: 12 }, { description: "kit" }]), 12);
});

test("assertBulkMinimum accepts exactly 15 across items", () => {
  assert.equal(assertBulkMinimum([{ quantity: 7 }, { quantity: 8 }]), 15);
});

test("assertBulkMinimum rejects a total below 15 with the current total in the message", () => {
  assert.throws(
    () => assertBulkMinimum([{ quantity: 5 }, { quantity: 9 }]),
    (err) => err.statusCode === 400 && /at least 15 pieces \(currently 14\)/.test(err.message),
  );
});

test("assertBulkMinimum rejects items with no quantities at all", () => {
  assert.throws(() => assertBulkMinimum([{ description: "custom" }]));
});
