/**
 * Database checks for sign-out: once a customer signs out, a copy of their
 * cookie is refused, while a fresh sign-in works.
 *
 * These write a row to the database in DATABASE_URL, so they run only when
 * RUN_DB_TESTS=1 and that database is on this machine. The row is removed
 * afterwards.
 *
 *   RUN_DB_TESTS=1 npm test
 */
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const { after, test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const prisma = require("../src/lib/prisma");
const { signCustomerToken, verifyCustomerToken, CUSTOMER_COOKIE_NAME } = require("../src/services/auth");
const { endCustomerSessions } = require("../src/services/customerAccounts");
const { requireCustomerAuth } = require("../src/middleware/requireCustomerAuth");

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

const created = { customers: [] };

async function makeCustomer() {
  const stamp = crypto.randomBytes(6).toString("hex");
  const customer = await prisma.customer.create({
    data: { email: `session-${stamp}@example.test`, passwordHash: "not-used-in-these-tests" },
  });
  created.customers.push(customer.id);
  return customer;
}

/** Runs the real auth middleware on a cookie value. Resolves with the error it passes on, if any. */
function runAuth(token) {
  return new Promise((resolve) => {
    const req = { cookies: { [CUSTOMER_COOKIE_NAME]: token } };
    requireCustomerAuth(req, {}, (err) => resolve({ err, req }));
  });
}

after(async () => {
  if (!RUN) return;
  if (created.customers.length) await prisma.customer.deleteMany({ where: { id: { in: created.customers } } });
  await prisma.$disconnect();
});

test("a token works until its customer signs out, then is refused", { skip: !RUN }, async () => {
  const customer = await makeCustomer();
  const token = signCustomerToken(customer);

  const before = await runAuth(token);
  assert.equal(before.err, undefined);
  assert.equal(before.req.customer.id, customer.id);

  await endCustomerSessions(verifyCustomerToken(token));

  const after = await runAuth(token);
  assert.equal(after.err?.statusCode, 401, "a copied cookie must stop working after sign-out");
});

test("a sign-in after sign-out gets a token that works", { skip: !RUN }, async () => {
  const customer = await makeCustomer();
  const oldToken = signCustomerToken(customer);
  await endCustomerSessions(verifyCustomerToken(oldToken));

  const current = await prisma.customer.findUnique({ where: { id: customer.id } });
  const newToken = signCustomerToken(current);

  const result = await runAuth(newToken);
  assert.equal(result.err, undefined);
  assert.equal(result.req.customer.id, customer.id);
  assert.equal((await runAuth(oldToken)).err?.statusCode, 401);
});

test("signing out with an invalid cookie changes nothing", { skip: !RUN }, async () => {
  const customer = await makeCustomer();
  await endCustomerSessions(null);
  await endCustomerSessions({ sub: customer.id, sv: 99 });
  const row = await prisma.customer.findUnique({ where: { id: customer.id } });
  assert.equal(row.sessionVersion, 0);
});
