const test = require("node:test");
const assert = require("node:assert/strict");
const { rfqItemSchema } = require("../src/validation/rfqs.schema");

function frontItem(position) {
  return {
    productId: "cotton-round-neck",
    quantity: 15,
    customizationData: {
      front: { enabled: true, placementKey: "front-center", position },
    },
  };
}

test("accepts a front logo position with centre and scale", () => {
  const result = rfqItemSchema.safeParse(frontItem({ cx: 50, cy: 30, scale: 1.2 }));
  assert.equal(result.success, true);
  assert.deepEqual(result.data.customizationData.front.position, { cx: 50, cy: 30, scale: 1.2 });
});

test("accepts a partial position, e.g. size changed without dragging", () => {
  const result = rfqItemSchema.safeParse(frontItem({ scale: 0.8 }));
  assert.equal(result.success, true);
});

test("accepts a front side without any position (the zone default)", () => {
  const result = rfqItemSchema.safeParse({
    productId: "cotton-round-neck",
    quantity: 15,
    customizationData: { front: { enabled: true, placementKey: "front-center" } },
  });
  assert.equal(result.success, true);
});

test("rejects a centre outside the photo", () => {
  assert.equal(rfqItemSchema.safeParse(frontItem({ cx: 120, cy: 30 })).success, false);
  assert.equal(rfqItemSchema.safeParse(frontItem({ cx: 50, cy: -1 })).success, false);
});

test("rejects a scale outside the allowed range", () => {
  assert.equal(rfqItemSchema.safeParse(frontItem({ scale: 0.1 })).success, false);
  assert.equal(rfqItemSchema.safeParse(frontItem({ scale: 5 })).success, false);
});

test("rejects unknown keys inside a position", () => {
  assert.equal(rfqItemSchema.safeParse(frontItem({ cx: 50, cy: 30, skew: 10 })).success, false);
});

test("accepts a rotation anywhere in a full turn, left or right", () => {
  const left = rfqItemSchema.safeParse(frontItem({ cx: 50, cy: 30, rotation: -180 }));
  const right = rfqItemSchema.safeParse(frontItem({ rotation: 180 }));
  const sideways = rfqItemSchema.safeParse(frontItem({ rotation: -90 }));
  assert.equal(left.success, true);
  assert.equal(left.data.customizationData.front.position.rotation, -180);
  assert.equal(right.success, true);
  assert.equal(sideways.success, true);
});

test("rejects a rotation beyond a full turn either way", () => {
  assert.equal(rfqItemSchema.safeParse(frontItem({ rotation: 181 })).success, false);
  assert.equal(rfqItemSchema.safeParse(frontItem({ rotation: -181 })).success, false);
});

test("accepts a back side position with rotation, the same as the front", () => {
  const result = rfqItemSchema.safeParse({
    productId: "cotton-round-neck",
    quantity: 15,
    customizationData: {
      back: { enabled: true, placementKey: "back-center", position: { cx: 50, cy: 46, scale: 1, rotation: -10 } },
    },
  });
  assert.equal(result.success, true);
  assert.equal(result.data.customizationData.back.position.rotation, -10);
});
