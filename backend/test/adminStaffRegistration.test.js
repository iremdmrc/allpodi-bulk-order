/**
 * Admin self-registration: the invite-code gate and the request schema.
 * These run without a database; the gate rejects before any DB call.
 */
const { test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { inviteCodeMatches, registerStaff } = require("../src/services/staffRegistration");
const { registerStaffSchema } = require("../src/validation/adminAuth.schema");

const VALID = {
  name: "New Admin",
  email: "new.admin@example.test",
  password: "long-enough-password",
  inviteCode: "the-invite-code",
};

let savedCode;
beforeEach(() => {
  savedCode = process.env.ADMIN_INVITE_CODE;
});
afterEach(() => {
  if (savedCode === undefined) delete process.env.ADMIN_INVITE_CODE;
  else process.env.ADMIN_INVITE_CODE = savedCode;
});

test("inviteCodeMatches: true only for the exact code", () => {
  assert.equal(inviteCodeMatches("abc-123", "abc-123"), true);
  assert.equal(inviteCodeMatches("abc-124", "abc-123"), false);
  assert.equal(inviteCodeMatches("abc", "abc-123"), false);
  assert.equal(inviteCodeMatches("", "abc-123"), false);
});

test("registerStaff: refuses everything while ADMIN_INVITE_CODE is unset", async () => {
  delete process.env.ADMIN_INVITE_CODE;
  await assert.rejects(registerStaff(VALID), (err) => err.statusCode === 404);
});

test("registerStaff: a wrong invite code is refused before any database work", async () => {
  process.env.ADMIN_INVITE_CODE = "the-invite-code";
  await assert.rejects(
    registerStaff({ ...VALID, inviteCode: "guess" }),
    (err) => err.statusCode === 403 && /invite code is not valid/.test(err.message),
  );
});

test("registerStaffSchema: accepts a complete request", () => {
  assert.equal(registerStaffSchema.safeParse(VALID).success, true);
});

test("registerStaffSchema: rejects a password shorter than 10 characters", () => {
  assert.equal(registerStaffSchema.safeParse({ ...VALID, password: "short" }).success, false);
});

test("registerStaffSchema: rejects a role field, so nobody can ask for SALES or ADMIN explicitly", () => {
  assert.equal(registerStaffSchema.safeParse({ ...VALID, role: "ADMIN" }).success, false);
});

test("registerStaffSchema: requires a name and an invite code", () => {
  assert.equal(registerStaffSchema.safeParse({ ...VALID, name: "" }).success, false);
  assert.equal(registerStaffSchema.safeParse({ ...VALID, inviteCode: "" }).success, false);
});
