const test = require("node:test");
const assert = require("node:assert/strict");
const { Prisma } = require("@prisma/client");
const rules = require("../src/services/producerBidRules");
const { isTransitionAllowed, OPEN_STATES } = require("../src/services/rfqStatusTransitions");

const bid = (status, extra = {}) => ({
  id: "b1",
  producerLabel: "Producer A",
  totalPrice: 1000,
  currency: "INR",
  leadTimeDays: 10,
  note: null,
  status,
  ...extra,
});

test("canEnterBids: only NEW, IN_PROGRESS and PENDING_BIDS accept bids", () => {
  assert.equal(rules.canEnterBids("NEW"), true);
  assert.equal(rules.canEnterBids("IN_PROGRESS"), true);
  assert.equal(rules.canEnterBids("PENDING_BIDS"), true);
  assert.equal(rules.canEnterBids("SENT_TO_PRODUCER"), false);
  assert.equal(rules.canEnterBids("QUOTED"), false);
  assert.equal(rules.canEnterBids("WON"), false);
  assert.equal(rules.canEnterBids("CANCELLED"), false);
});

test("canEditBid and canDeleteBid: only OPEN bids on an entry-stage RFQ", () => {
  assert.equal(rules.canEditBid(bid("OPEN"), "PENDING_BIDS"), true);
  assert.equal(rules.canEditBid(bid("SELECTED"), "PENDING_BIDS"), false);
  assert.equal(rules.canEditBid(bid("NOT_SELECTED"), "PENDING_BIDS"), false);
  assert.equal(rules.canEditBid(bid("OPEN"), "SENT_TO_PRODUCER"), false);
  assert.equal(rules.canDeleteBid(bid("OPEN"), "IN_PROGRESS"), true);
  assert.equal(rules.canDeleteBid(bid("SELECTED"), "SENT_TO_PRODUCER"), false);
});

test("statusAfterBidAdded: first bid moves NEW or IN_PROGRESS to PENDING_BIDS", () => {
  assert.equal(rules.statusAfterBidAdded("NEW"), "PENDING_BIDS");
  assert.equal(rules.statusAfterBidAdded("IN_PROGRESS"), "PENDING_BIDS");
  assert.equal(rules.statusAfterBidAdded("PENDING_BIDS"), "PENDING_BIDS");
  assert.equal(rules.statusAfterBidAdded("QUOTED"), "QUOTED");
});

test("statusAfterBidRemoved: removing the last open bid returns PENDING_BIDS to IN_PROGRESS", () => {
  assert.equal(rules.statusAfterBidRemoved("PENDING_BIDS", 0), "IN_PROGRESS");
  assert.equal(rules.statusAfterBidRemoved("PENDING_BIDS", 1), "PENDING_BIDS");
  assert.equal(rules.statusAfterBidRemoved("NEW", 0), "NEW");
});

test("canSelectBid: needs PENDING_BIDS and no completed checkout", () => {
  assert.equal(rules.canSelectBid({ status: "PENDING_BIDS", checkoutCompletedAt: null }), true);
  assert.equal(rules.canSelectBid({ status: "PENDING_BIDS", checkoutCompletedAt: new Date() }), false);
  assert.equal(rules.canSelectBid({ status: "SENT_TO_PRODUCER", checkoutCompletedAt: null }), false);
  assert.equal(rules.canSelectBid({ status: "IN_PROGRESS", checkoutCompletedAt: null }), false);
});

test("bidsVisibleToCustomer: open bids while choosing, only the selected bid afterwards, nothing otherwise", () => {
  const bids = [bid("OPEN", { id: "a" }), bid("SELECTED", { id: "b" }), bid("NOT_SELECTED", { id: "c" })];
  assert.deepEqual(
    rules.bidsVisibleToCustomer("PENDING_BIDS", bids).map((x) => x.id),
    ["a"],
  );
  assert.deepEqual(
    rules.bidsVisibleToCustomer("SENT_TO_PRODUCER", bids).map((x) => x.id),
    ["b"],
  );
  assert.deepEqual(rules.bidsVisibleToCustomer("IN_PROGRESS", bids), []);
  assert.deepEqual(rules.bidsVisibleToCustomer("NEW", bids), []);
});

test("serializeCustomerBid: keeps only customer-facing fields and converts the price to a number", () => {
  const out = rules.serializeCustomerBid({
    id: "x",
    producerLabel: "Producer B",
    totalPrice: new Prisma.Decimal("2500.50"), // the real Prisma Decimal type
    currency: "INR",
    leadTimeDays: 14,
    note: "Fast",
    status: "OPEN",
    createdByUserId: "staff-1",
    rfqId: "rfq-1",
  });
  assert.deepEqual(out, {
    id: "x",
    producerLabel: "Producer B",
    totalPrice: 2500.5,
    currency: "INR",
    leadTimeDays: 14,
    note: "Fast",
    status: "OPEN",
  });
});

test("staff can move an RFQ into PENDING_BIDS and the customer stage into SENT_TO_PRODUCER", () => {
  assert.equal(isTransitionAllowed("NEW", "PENDING_BIDS"), true);
  assert.equal(isTransitionAllowed("IN_PROGRESS", "PENDING_BIDS"), true);
  assert.equal(isTransitionAllowed("PENDING_BIDS", "SENT_TO_PRODUCER"), true);
  assert.equal(isTransitionAllowed("SENT_TO_PRODUCER", "WON"), true);
  assert.equal(isTransitionAllowed("SENT_TO_PRODUCER", "PENDING_BIDS"), false);
  assert.equal(isTransitionAllowed("WON", "PENDING_BIDS"), false);
});

test("OPEN_STATES includes both new stages", () => {
  assert.ok(OPEN_STATES.includes("PENDING_BIDS"));
  assert.ok(OPEN_STATES.includes("SENT_TO_PRODUCER"));
});
