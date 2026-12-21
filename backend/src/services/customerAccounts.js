/**
 * Customer accounts: register, sign in, and the customer's own request list.
 * Bid comparison and selection live in producerBids.js and are reused here.
 */
const crypto = require("node:crypto");
const prisma = require("../lib/prisma");
const ApiError = require("../utils/ApiError");
const { hashPassword, verifyPassword } = require("./auth");
const { normaliseEmail } = require("./customerAccountRules");

// Sign-in gives one message for both "no such email" and "wrong password", and
// takes the same time for both (see dummyHash below), so the login response
// alone does not reveal which emails have accounts.
//
// Registration is different: it must say "already exists" so the person can
// sign in instead. That does reveal an account's email. Hiding it would need an
// email verification step, which this app does not have yet.
const INVALID_CREDENTIALS = "Invalid email or password.";

// A real bcrypt hash of a random value, created on first use. An unknown email
// is still checked against it, so its response takes as long as a wrong password.
let dummyHashPromise = null;
function dummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(crypto.randomBytes(16).toString("hex"));
  }
  return dummyHashPromise;
}

function serializeCustomer(customer) {
  return { id: customer.id, email: customer.email, name: customer.name || null };
}

async function registerCustomer({ email, password, name }) {
  const normalised = normaliseEmail(email);
  const passwordHash = await hashPassword(password);
  try {
    return await prisma.customer.create({
      data: {
        email: normalised,
        name: name || null,
        passwordHash,
        lastLoginAt: new Date(),
      },
    });
  } catch (err) {
    if (err.code === "P2002") {
      throw ApiError.conflict("An account with this email already exists. Sign in instead.");
    }
    throw err;
  }
}

async function loginCustomer({ email, password }) {
  const customer = await prisma.customer.findUnique({ where: { email: normaliseEmail(email) } });
  if (!customer) {
    await verifyPassword(password, await dummyHash());
    throw new ApiError(401, INVALID_CREDENTIALS);
  }

  const valid = await verifyPassword(password, customer.passwordHash);
  if (!valid) throw new ApiError(401, INVALID_CREDENTIALS);

  return prisma.customer.update({
    where: { id: customer.id },
    data: { lastLoginAt: new Date() },
  });
}

/**
 * Signs the customer out everywhere: bumps the session version, so every token
 * issued before (this browser's or any other's) is refused from now on.
 * Only a token that still matches the stored version can do this.
 */
async function endCustomerSessions(payload) {
  if (!payload?.sub) return;
  await prisma.customer.updateMany({
    where: { id: payload.sub, sessionVersion: payload.sv ?? 0 },
    data: { sessionVersion: { increment: 1 } },
  });
}

module.exports = { registerCustomer, loginCustomer, serializeCustomer, endCustomerSessions };
