/**
 * Database checks for creating a request through the real createRfq service:
 * a request of 15 or more pieces is stored as PENDING_BIDS (the customer sees
 * "Awaiting bids"), and a request under 15 pieces is refused before any write.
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
const { createRfq } = require("../src/services/rfqService");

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

const created = { submissionIds: [] };

function payload(quantity) {
  const stamp = crypto.randomBytes(6).toString("hex");
  const submissionId = `test-create-${stamp}`;
  created.submissionIds.push(submissionId);
  return {
    submissionId,
    sourceType: "OTHER",
    sourcePath: "/test-create-status",
    contact: { name: "Create Status Test", phone: `+99998${stamp}` },
    items: [{ productId: "cotton-round-neck", quantity }],
  };
}

after(async () => {
  if (!RUN) return;
  const rfqs = await prisma.rFQ.findMany({
    where: { submissionId: { in: created.submissionIds } },
    select: { id: true, contactId: true },
  });
  if (rfqs.length) await prisma.rFQ.deleteMany({ where: { id: { in: rfqs.map((r) => r.id) } } });
  const contactIds = [...new Set(rfqs.map((r) => r.contactId).filter(Boolean))];
  if (contactIds.length) await prisma.contact.deleteMany({ where: { id: { in: contactIds } } });
  await prisma.$disconnect();
});

test("a request of 15 pieces is stored as PENDING_BIDS", { skip: !RUN }, async () => {
  const body = payload(15);
  const result = await createRfq(body);
  assert.equal(result.status, "PENDING_BIDS");

  const row = await prisma.rFQ.findUnique({ where: { submissionId: body.submissionId } });
  assert.equal(row.status, "PENDING_BIDS");
});

test("a request under 15 pieces is refused and nothing is written", { skip: !RUN }, async () => {
  const body = payload(14);
  await assert.rejects(() => createRfq(body), (err) => err.statusCode === 400);

  const row = await prisma.rFQ.findUnique({ where: { submissionId: body.submissionId } });
  assert.equal(row, null);
});
