/**
 * The admin request list shows the size split and the print areas a request uses.
 * These are summed across every colour of the request.
 */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { serializeRfqSummary } = require("../src/services/serializeAdmin");

function rfqWith(items) {
  return {
    id: "rfq-1",
    reference: "PL-RQ-TEST-1",
    status: "PENDING_BIDS",
    sourceType: "OTHER",
    contact: { name: "Test", phone: "+10000000000", company: null, companyNameRaw: null },
    assignedTo: null,
    createdAt: new Date("2026-12-20T00:00:00Z"),
    items,
  };
}

test("sizeTotals adds up each size across colours, skipping zero counts", () => {
  const summary = serializeRfqSummary(
    rfqWith([
      { quantity: 10, customizationData: { sizes: { M: 5, L: 5 } } },
      { quantity: 6, customizationData: { sizes: { M: 2, XL: 4, S: 0 } } },
    ]),
  );
  assert.deepEqual(summary.sizeTotals, [
    { size: "M", count: 7 },
    { size: "L", count: 5 },
    { size: "XL", count: 4 },
  ]);
});

test("sizeTotals lists sizes smallest to largest, whatever order the stored map comes back in", () => {
  const summary = serializeRfqSummary(
    rfqWith([{ quantity: 6, customizationData: { sizes: { XL: 1, M: 2, S: 3 } } }]),
  );
  assert.deepEqual(summary.sizeTotals, [
    { size: "S", count: 3 },
    { size: "M", count: 2 },
    { size: "XL", count: 1 },
  ]);
});

test("printAreas lists each enabled area once, in the studio's order", () => {
  const summary = serializeRfqSummary(
    rfqWith([
      { quantity: 5, customizationData: { front: { enabled: true }, leftSleeve: { enabled: true } } },
      { quantity: 5, customizationData: { front: { enabled: true }, pocket: { enabled: true }, back: { enabled: false } } },
    ]),
  );
  assert.deepEqual(summary.printAreas, ["Front", "Chest / Pocket", "Left Sleeve"]);
});

test("a request without customization has no sizes and no print areas", () => {
  const summary = serializeRfqSummary(rfqWith([{ quantity: 20, customizationData: null }]));
  assert.deepEqual(summary.sizeTotals, []);
  assert.deepEqual(summary.printAreas, []);
});
