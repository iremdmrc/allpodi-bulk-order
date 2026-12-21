const test = require("node:test");
const assert = require("node:assert/strict");
const { rfqItemSchema } = require("../src/validation/rfqs.schema");

function item(extra) {
  return { productId: "premium-polo", colorId: "navy", quantity: 15, ...extra };
}

test("accepts a size split that adds up to the item quantity", () => {
  const result = rfqItemSchema.safeParse(item({ sizes: { S: 5, M: 5, L: 5 } }));
  assert.equal(result.success, true);
  assert.deepEqual(result.data.sizes, { S: 5, M: 5, L: 5 });
});

test("rejects a size split that does not add up to the item quantity", () => {
  assert.equal(rfqItemSchema.safeParse(item({ sizes: { S: 5, M: 5 } })).success, false);
  assert.equal(rfqItemSchema.safeParse(item({ sizes: { S: 10, M: 10 } })).success, false);
});

test("accepts an item without a size split", () => {
  assert.equal(rfqItemSchema.safeParse(item({})).success, true);
});

test("rejects a negative count in the size split", () => {
  assert.equal(rfqItemSchema.safeParse(item({ sizes: { S: -5, M: 20 } })).success, false);
});
