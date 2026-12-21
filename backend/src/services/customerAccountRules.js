/**
 * Pure rules for customer accounts. No database access here, so they can be
 * unit tested directly.
 */

/**
 * A request can be linked to an account once. Linking it again to the same
 * account is harmless (returns true). Linking a request that already belongs
 * to another account is refused, so holding a bids link cannot take over
 * someone else's request.
 */
function canLinkRequestToCustomer(rfq, customerId) {
  if (!rfq.customerId) return true;
  return rfq.customerId === customerId;
}

/** Normalises an email for storage and lookup: trimmed, lower case. */
function normaliseEmail(email) {
  return String(email || "").trim().toLowerCase();
}

module.exports = { canLinkRequestToCustomer, normaliseEmail };
