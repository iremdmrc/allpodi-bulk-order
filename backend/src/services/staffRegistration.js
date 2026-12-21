/**
 * Admin (staff) self-registration, gated by an invite code.
 *
 * Staff accounts are powerful, so this is not open signup: the server needs
 * ADMIN_INVITE_CODE set, and the caller must send the same code. If the
 * variable is unset the endpoint is switched off entirely. The code is
 * compared as SHA-256 digests with timingSafeEqual, so neither its value nor
 * its length leaks through response timing.
 */
const crypto = require("node:crypto");
const prisma = require("../lib/prisma");
const ApiError = require("../utils/ApiError");
const { hashPassword } = require("./auth");

function digest(value) {
  return crypto.createHash("sha256").update(String(value)).digest();
}

function inviteCodeMatches(provided, expected) {
  return crypto.timingSafeEqual(digest(provided), digest(expected));
}

/**
 * Creates an ADMIN staff user. Returns the new row. Does not sign anyone in:
 * the page signs in afterwards through the normal login route.
 */
async function registerStaff({ name, email, password, inviteCode }) {
  const expected = process.env.ADMIN_INVITE_CODE;
  if (!expected) throw ApiError.notFound("Admin registration is not enabled on this server.");
  if (!inviteCodeMatches(inviteCode, expected)) {
    throw new ApiError(403, "The invite code is not valid.");
  }

  const existing = await prisma.staffUser.findUnique({ where: { email } });
  if (existing) throw ApiError.conflict("An admin account with this email already exists.");

  try {
    return await prisma.staffUser.create({
      data: {
        name,
        email,
        passwordHash: await hashPassword(password),
        role: "ADMIN",
        active: true,
      },
    });
  } catch (err) {
    // Two registrations with the same email at once: the unique index decides.
    if (err?.code === "P2002") throw ApiError.conflict("An admin account with this email already exists.");
    throw err;
  }
}

module.exports = { registerStaff, inviteCodeMatches };
