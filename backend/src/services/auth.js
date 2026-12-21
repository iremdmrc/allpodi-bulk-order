/**
 * Password hashing + JWT issuing/verification for staff auth.
 *
 * Token strategy (Phase 3 §5/§42): a short-lived JWT (4h) carried in an
 * HttpOnly, SameSite=Strict cookie — never localStorage, so it's invisible
 * to any XSS in the admin bundle. The signature alone is NOT trusted as
 * proof of a valid session: requireStaffAuth (middleware) re-reads the
 * StaffUser row on every request and rejects if it's gone or `active` is
 * now false. That gives real, immediate revocation (deactivate a user and
 * their live token stops working on their very next request) without
 * needing a token-blocklist table — the practical alternative to full
 * server-side session storage for a small internal tool. Logout simply
 * clears the cookie; the 4h expiry is the outer bound if a token is ever
 * stolen before that.
 */
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET;
const TOKEN_TTL_SECONDS = 4 * 60 * 60; // 4h
const COOKIE_NAME = "pl_admin_token";

if (!JWT_SECRET && process.env.NODE_ENV !== "test") {
  throw new Error("JWT_SECRET must be set — see .env.example");
}

async function hashPassword(plain) {
  return bcrypt.hash(plain, 12);
}

async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

function signStaffToken(staffUser) {
  return jwt.sign({ sub: staffUser.id, role: staffUser.role }, JWT_SECRET, {
    expiresIn: TOKEN_TTL_SECONDS,
  });
}

/** Returns the decoded payload, or null if missing/expired/invalid. */
function verifyStaffToken(token) {
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    // Customer tokens share the signing secret. Never accept one as staff.
    return payload.kind === CUSTOMER_KIND ? null : payload;
  } catch {
    return null;
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: TOKEN_TTL_SECONDS * 1000,
    path: "/",
  };
}

// ── Customer accounts ─────────────────────────────────────────────────────
// Same approach as staff (HttpOnly, SameSite=Strict, re-read on every request),
// but a separate cookie and a `kind` claim, and a longer session because a
// customer may come back to compare bids over several days.

const CUSTOMER_KIND = "customer";
const CUSTOMER_COOKIE_NAME = "allpodi_customer_token";
const CUSTOMER_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

function signCustomerToken(customer) {
  // `sv` is the customer's session version at sign-in. Sign-out bumps it, which
  // invalidates every token issued before.
  return jwt.sign({ sub: customer.id, kind: CUSTOMER_KIND, sv: customer.sessionVersion ?? 0 }, JWT_SECRET, {
    expiresIn: CUSTOMER_TOKEN_TTL_SECONDS,
  });
}

/** Returns the decoded payload only for a valid, unexpired customer token. */
function verifyCustomerToken(token) {
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    return payload.kind === CUSTOMER_KIND ? payload : null;
  } catch {
    return null;
  }
}

function customerCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: CUSTOMER_TOKEN_TTL_SECONDS * 1000,
    path: "/",
  };
}

module.exports = {
  COOKIE_NAME,
  hashPassword,
  verifyPassword,
  signStaffToken,
  verifyStaffToken,
  cookieOptions,
  CUSTOMER_COOKIE_NAME,
  signCustomerToken,
  verifyCustomerToken,
  customerCookieOptions,
};
