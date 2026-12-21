/**
 * Database checks for the customer account rules: a customer only reaches their
 * own requests, and a request is linked to one account only, even when two
 * accounts claim it at the same time.
 *
 * These write rows to the database in DATABASE_URL, so they run only when
 * RUN_DB_TESTS=1 and that database is on this machine. Every row they create is
 * removed afterwards.
 *
 *   RUN_DB_TESTS=1 npm test
 */
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const prisma = require("../src/lib/prisma");
const { generateToken, hashToken } = require("../src/services/quoteToken");
const producerBids = require("../src/services/producerBids");

const RUN = process.env.RUN_DB_TESTS === "1";

function isLocalDatabase() {
  try {
    const host = new URL(process.env.DATABASE_URL || "").hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
}

if (RUN && !isLocalDatabase()) {
  throw new Error("RUN_DB_TESTS=1 refuses a database that is not on this machine.");
}

const created = { customers: [], contacts: [], rfqs: [] };

async function makeCustomer() {
  const stamp = crypto.randomBytes(6).toString("hex");
  const customer = await prisma.customer.create({
    data: { email: `ownership-${stamp}@example.test`, passwordHash: "not-used-in-these-tests" },
  });
  created.customers.push(customer.id);
  return customer;
}

/** A request in PENDING_BIDS with one open bid. Optionally linked to an account. */
async function makeRequest({ customerId = null, withBid = false, token = generateToken().raw } = {}) {
  const stamp = crypto.randomBytes(6).toString("hex");
  const contact = await prisma.contact.create({
    data: { name: "Ownership Test", phone: `+99999${stamp}`, phoneRaw: `+99999${stamp}` },
  });
  created.contacts.push(contact.id);
  const rfq = await prisma.rFQ.create({
    data: {
      reference: `TEST-OWN-${stamp}`,
      contactId: contact.id,
      status: "PENDING_BIDS",
      sourceType: "OTHER",
      sourcePath: "/test-ownership",
      submissionId: `test-own-${stamp}`,
      customerId,
      bidsAccessTokenHash: hashToken(token),
      bidsAccessTokenCreatedAt: new Date(),
    },
  });
  created.rfqs.push(rfq.id);
  let bidId = null;
  if (withBid) {
    const bid = await prisma.producerBid.create({
      data: { rfqId: rfq.id, producerLabel: "Test Producer A", totalPrice: 100, leadTimeDays: 7 },
    });
    bidId = bid.id;
  }
  return { rfq, token, bidId };
}

function statusOf(err) {
  return err && err.statusCode;
}

after(async () => {
  if (!RUN) return;
  // Requests first, then contacts (a request points at its contact), then accounts.
  if (created.rfqs.length) await prisma.rFQ.deleteMany({ where: { id: { in: created.rfqs } } });
  if (created.contacts.length) await prisma.contact.deleteMany({ where: { id: { in: created.contacts } } });
  if (created.customers.length) await prisma.customer.deleteMany({ where: { id: { in: created.customers } } });
  await prisma.$disconnect();
});

const skip = RUN ? false : "set RUN_DB_TESTS=1 to run database checks";

test("a customer sees only their own request", { skip }, async () => {
  const owner = await makeCustomer();
  const other = await makeCustomer();
  const { rfq } = await makeRequest({ customerId: owner.id });

  const seen = await producerBids.getRequestForAccount(owner.id, rfq.reference);
  assert.equal(seen.reference, rfq.reference);

  await assert.rejects(
    () => producerBids.getRequestForAccount(other.id, rfq.reference),
    (err) => statusOf(err) === 404,
  );
});

test("a customer cannot select a bid on someone else's request", { skip }, async () => {
  const owner = await makeCustomer();
  const other = await makeCustomer();
  const { rfq, bidId } = await makeRequest({ customerId: owner.id, withBid: true });

  await assert.rejects(
    () => producerBids.selectBidForAccount(other.id, rfq.reference, bidId),
    (err) => statusOf(err) === 404,
  );
  const stored = await prisma.rFQ.findUnique({ where: { id: rfq.id }, select: { checkoutCompletedAt: true } });
  assert.equal(stored.checkoutCompletedAt, null, "a refused selection must not complete checkout");
});

test("the owner can select a bid, and it becomes the chosen one", { skip }, async () => {
  const owner = await makeCustomer();
  const { rfq, bidId } = await makeRequest({ customerId: owner.id, withBid: true });

  await producerBids.selectBidForAccount(owner.id, rfq.reference, bidId);

  const bid = await prisma.producerBid.findUnique({ where: { id: bidId }, select: { status: true } });
  assert.equal(bid.status, "SELECTED");
  const done = await prisma.rFQ.findUnique({ where: { id: rfq.id }, select: { checkoutCompletedAt: true } });
  assert.ok(done.checkoutCompletedAt instanceof Date);
});

test("an unlinked request is claimed once; another account is refused", { skip }, async () => {
  const first = await makeCustomer();
  const second = await makeCustomer();
  const { rfq, token } = await makeRequest();

  const claimed = await producerBids.claimRequestForAccount(first.id, token);
  assert.equal(claimed.reference, rfq.reference);

  await assert.rejects(
    () => producerBids.claimRequestForAccount(second.id, token),
    (err) => statusOf(err) === 409,
  );

  // The same account claiming again is harmless.
  const again = await producerBids.claimRequestForAccount(first.id, token);
  assert.equal(again.reference, rfq.reference);

  const stored = await prisma.rFQ.findUnique({ where: { id: rfq.id }, select: { customerId: true } });
  assert.equal(stored.customerId, first.id);
});

test("two accounts claiming at the same time: exactly one wins", { skip }, async () => {
  const a = await makeCustomer();
  const b = await makeCustomer();
  const { rfq, token } = await makeRequest();

  const results = await Promise.allSettled([
    producerBids.claimRequestForAccount(a.id, token),
    producerBids.claimRequestForAccount(b.id, token),
  ]);

  const won = results.filter((r) => r.status === "fulfilled");
  const lost = results.filter((r) => r.status === "rejected");
  assert.equal(won.length, 1, "exactly one account should link the request");
  assert.equal(lost.length, 1);
  assert.equal(statusOf(lost[0].reason), 409);

  const stored = await prisma.rFQ.findUnique({ where: { id: rfq.id }, select: { customerId: true } });
  const winnerId = results[0].status === "fulfilled" ? a.id : b.id;
  assert.equal(stored.customerId, winnerId);
});
