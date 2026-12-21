const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createProducerBidSchema,
  updateProducerBidSchema,
  selectBidSchema,
} = require("../src/validation/producerBids.schema");

const valid = {
  producerLabel: "Producer A",
  totalPrice: 45000,
  leadTimeDays: 12,
  note: "Includes setup",
};

test("createProducerBidSchema: accepts a complete bid", () => {
  assert.equal(createProducerBidSchema.safeParse(valid).success, true);
});

test("createProducerBidSchema: note may be omitted or null", () => {
  const { note, ...noNote } = valid;
  assert.equal(createProducerBidSchema.safeParse(noNote).success, true);
  assert.equal(createProducerBidSchema.safeParse({ ...valid, note: null }).success, true);
});

test("createProducerBidSchema: coerces numeric strings from forms", () => {
  const out = createProducerBidSchema.parse({ ...valid, totalPrice: "45000", leadTimeDays: "12" });
  assert.equal(out.totalPrice, 45000);
  assert.equal(out.leadTimeDays, 12);
});

test("createProducerBidSchema: rejects a non-positive price", () => {
  assert.equal(createProducerBidSchema.safeParse({ ...valid, totalPrice: 0 }).success, false);
  assert.equal(createProducerBidSchema.safeParse({ ...valid, totalPrice: -5 }).success, false);
});

test("createProducerBidSchema: rejects a lead time outside 1..365 days or non-integer", () => {
  assert.equal(createProducerBidSchema.safeParse({ ...valid, leadTimeDays: 0 }).success, false);
  assert.equal(createProducerBidSchema.safeParse({ ...valid, leadTimeDays: 366 }).success, false);
  assert.equal(createProducerBidSchema.safeParse({ ...valid, leadTimeDays: 2.5 }).success, false);
});

test("createProducerBidSchema: rejects an empty producer label and unknown keys (e.g. currency)", () => {
  assert.equal(createProducerBidSchema.safeParse({ ...valid, producerLabel: "   " }).success, false);
  assert.equal(createProducerBidSchema.safeParse({ ...valid, currency: "USD" }).success, false);
});

test("updateProducerBidSchema: needs at least one field", () => {
  assert.equal(updateProducerBidSchema.safeParse({}).success, false);
  assert.equal(updateProducerBidSchema.safeParse({ totalPrice: 50000 }).success, true);
  assert.equal(updateProducerBidSchema.safeParse({ note: null }).success, true);
});

test("selectBidSchema: needs a uuid bidId and nothing else", () => {
  assert.equal(selectBidSchema.safeParse({ bidId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301" }).success, true);
  assert.equal(selectBidSchema.safeParse({ bidId: "not-a-uuid" }).success, false);
  assert.equal(
    selectBidSchema.safeParse({ bidId: "3f2504e0-4f89-41d3-9a0c-0305e82c3301", extra: 1 }).success,
    false,
  );
});
