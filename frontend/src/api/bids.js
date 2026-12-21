/**
 * Customer-facing producer bids API (token-gated, same model as /quote/:token).
 * The token comes from the customer's bids link, never from an RFQ reference.
 */
import { apiGet, apiPost } from "./http";

/** @returns {Promise<{request: {reference, status, currency, items, totalQuantity, bids, checkout}}>} */
export function getBidsByToken(token) {
  return apiGet(`/bids/${encodeURIComponent(token)}`);
}

/** Picks one bid and completes the mock checkout. */
export function selectBidByToken(token, bidId) {
  return apiPost(`/bids/${encodeURIComponent(token)}/select`, { bidId });
}
