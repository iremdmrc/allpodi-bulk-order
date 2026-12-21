const asyncHandler = require("../utils/asyncHandler");
const sendSuccess = require("../utils/sendSuccess");
const {
  CUSTOMER_COOKIE_NAME,
  signCustomerToken,
  verifyCustomerToken,
  customerCookieOptions,
} = require("../services/auth");
const customerAccounts = require("../services/customerAccounts");
const producerBids = require("../services/producerBids");

function setSessionCookie(res, customer) {
  res.cookie(CUSTOMER_COOKIE_NAME, signCustomerToken(customer), customerCookieOptions());
}

// POST /api/v1/account/register
exports.register = asyncHandler(async (req, res) => {
  const customer = await customerAccounts.registerCustomer(req.validated.body);
  setSessionCookie(res, customer);
  sendSuccess(res, { customer: customerAccounts.serializeCustomer(customer) }, 201);
});

// POST /api/v1/account/login
exports.login = asyncHandler(async (req, res) => {
  const customer = await customerAccounts.loginCustomer(req.validated.body);
  setSessionCookie(res, customer);
  sendSuccess(res, { customer: customerAccounts.serializeCustomer(customer) });
});

// POST /api/v1/account/logout
exports.logout = asyncHandler(async (req, res) => {
  // Revoke server-side too, so a copy of the cookie cannot be used after sign-out.
  const token = req.cookies?.[CUSTOMER_COOKIE_NAME];
  await customerAccounts.endCustomerSessions(token ? verifyCustomerToken(token) : null);
  res.clearCookie(CUSTOMER_COOKIE_NAME, { ...customerCookieOptions(), maxAge: undefined });
  sendSuccess(res, { loggedOut: true });
});

// GET /api/v1/account/me
exports.me = asyncHandler(async (req, res) => {
  sendSuccess(res, { customer: customerAccounts.serializeCustomer(req.customer) });
});

// GET /api/v1/account/requests
exports.listRequests = asyncHandler(async (req, res) => {
  const requests = await producerBids.listRequestsForAccount(req.customer.id);
  sendSuccess(res, { requests });
});

// GET /api/v1/account/requests/:reference
exports.getRequest = asyncHandler(async (req, res) => {
  const request = await producerBids.getRequestForAccount(req.customer.id, req.validated.params.reference);
  sendSuccess(res, { request });
});

// POST /api/v1/account/requests/:reference/select
exports.selectBid = asyncHandler(async (req, res) => {
  const request = await producerBids.selectBidForAccount(
    req.customer.id,
    req.validated.params.reference,
    req.validated.body.bidId,
  );
  sendSuccess(res, { request });
});

// POST /api/v1/account/claim
exports.claimRequest = asyncHandler(async (req, res) => {
  const request = await producerBids.claimRequestForAccount(req.customer.id, req.validated.body.bidsToken);
  sendSuccess(res, { request });
});
