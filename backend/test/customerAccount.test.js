process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-not-for-production";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  signCustomerToken,
  verifyCustomerToken,
  signStaffToken,
  verifyStaffToken,
} = require("../src/services/auth");
const { canLinkRequestToCustomer, normaliseEmail } = require("../src/services/customerAccountRules");
const { registerSchema, loginSchema, claimSchema, referenceParamSchema } = require("../src/validation/customerAccount.schema");

test("customer token: round-trips the customer id", () => {
  const token = signCustomerToken({ id: "cust-1" });
  const payload = verifyCustomerToken(token);
  assert.equal(payload.sub, "cust-1");
  assert.equal(payload.kind, "customer");
});

test("customer token: a staff token is not accepted as a customer", () => {
  const staffToken = signStaffToken({ id: "staff-1", role: "ADMIN" });
  assert.equal(verifyCustomerToken(staffToken), null);
});

test("staff token: a customer token is not accepted as staff", () => {
  const customerToken = signCustomerToken({ id: "cust-1" });
  assert.equal(verifyStaffToken(customerToken), null);
});

test("customer token: rejects a garbage token", () => {
  assert.equal(verifyCustomerToken("not-a-real-token"), null);
});

test("canLinkRequestToCustomer: an unlinked request can be claimed", () => {
  assert.equal(canLinkRequestToCustomer({ customerId: null }, "cust-1"), true);
});

test("canLinkRequestToCustomer: the same account can claim again", () => {
  assert.equal(canLinkRequestToCustomer({ customerId: "cust-1" }, "cust-1"), true);
});

test("canLinkRequestToCustomer: another account cannot take over a linked request", () => {
  assert.equal(canLinkRequestToCustomer({ customerId: "cust-1" }, "cust-2"), false);
});

test("normaliseEmail: trims and lower-cases", () => {
  assert.equal(normaliseEmail("  Ayse.Demir@Example.COM "), "ayse.demir@example.com");
  assert.equal(normaliseEmail(undefined), "");
});

test("registerSchema: normalises the email and keeps an optional name", () => {
  const parsed = registerSchema.parse({
    email: "  Buyer@Example.com ",
    password: "long-enough-password",
    name: "  Buyer  ",
  });
  assert.equal(parsed.email, "buyer@example.com");
  assert.equal(parsed.name, "Buyer");
});

test("registerSchema: rejects a password shorter than 10 characters", () => {
  assert.equal(registerSchema.safeParse({ email: "a@b.co", password: "short" }).success, false);
});

test("registerSchema: rejects unknown fields", () => {
  const result = registerSchema.safeParse({ email: "a@b.co", password: "long-enough-password", role: "ADMIN" });
  assert.equal(result.success, false);
});

test("loginSchema: requires an email and a password", () => {
  assert.equal(loginSchema.safeParse({ email: "a@b.co" }).success, false);
  assert.equal(loginSchema.safeParse({ email: "a@b.co", password: "x" }).success, true);
});

test("claimSchema: needs a bids token of a plausible length", () => {
  assert.equal(claimSchema.safeParse({ bidsToken: "short" }).success, false);
  assert.equal(claimSchema.safeParse({ bidsToken: "a-token-that-is-long-enough" }).success, true);
});

test("referenceParamSchema: accepts a request reference, rejects an empty one", () => {
  assert.equal(referenceParamSchema.safeParse({ reference: "PL-RQ-2026-000123" }).success, true);
  assert.equal(referenceParamSchema.safeParse({ reference: "" }).success, false);
});
