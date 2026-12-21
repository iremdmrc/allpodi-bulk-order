/**
 * Protects the customer account routes. Reads the customer cookie, verifies
 * the JWT, then re-checks the Customer row exists. The signature alone is not
 * enough, so a deleted account stops working on its next request.
 */
const asyncHandler = require("../utils/asyncHandler");
const ApiError = require("../utils/ApiError");
const prisma = require("../lib/prisma");
const { CUSTOMER_COOKIE_NAME, verifyCustomerToken } = require("../services/auth");

const requireCustomerAuth = asyncHandler(async (req, res, next) => {
  const token = req.cookies?.[CUSTOMER_COOKIE_NAME];
  const payload = token ? verifyCustomerToken(token) : null;
  if (!payload) throw new ApiError(401, "Please sign in to see your requests.");

  const customer = await prisma.customer.findUnique({ where: { id: payload.sub } });
  // A token from before the customer signed out carries an older version.
  if (!customer || (payload.sv ?? 0) !== customer.sessionVersion) {
    throw new ApiError(401, "Please sign in to see your requests.");
  }

  req.customer = customer;
  next();
});

module.exports = { requireCustomerAuth };
