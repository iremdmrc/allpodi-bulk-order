import { apiPost } from "./http";
import { buildSubmissionEnvelope } from "./submission";
import { rememberRequest } from "../utils/myRequests";

/**
 * `items[].productId`/`colorId`/`variantId` are the catalogue's real
 * identifiers — the product SLUG, color SLUG, and variant CODE respectively
 * (the same values already used as `id` throughout the frontend catalogue
 * shape — see src/api/adapters.js). A described/custom item (Kit Builder,
 * a conceptual gifting collection) omits productId and sets `description`
 * instead.
 *
 * @param {{
 *   contact: {name, phone, email?, companyName?},
 *   message?: string,
 *   deliveryCity?: string,
 *   deliveryPin?: string,
 *   requirementData?: object,
 *   items: Array<{
 *     productId?: string, description?: string, colorId?: string, variantId?: string,
 *     quantity?: number,
 *     customizationData?: { front?: {enabled, placementKey?, artworkAssetId?}, back?: {...} },
 *   }>,
 *   sourceType: string, sourceContext?: object, submissionId?: string,
 * }} input
 * @returns {Promise<{id, reference, status, itemCount, createdAt, bidsToken?}>}
 *   `bidsToken` is the customer's /bids/:token key. It is present only on the
 *   first successful submit (a retried submit returns the reference without it).
 */
export async function submitRfq({
  contact,
  message,
  deliveryCity,
  deliveryPin,
  requirementData,
  items,
  sourceType,
  sourceContext,
  submissionId,
}) {
  const envelope = buildSubmissionEnvelope({ submissionId, sourceType, sourceContext });
  const { rfq } = await apiPost("/rfqs", {
    contact,
    message,
    deliveryCity,
    deliveryPin,
    requirementData,
    items,
    ...envelope,
  });
  // Only the first successful submit carries bidsToken (see the note above).
  if (rfq?.bidsToken) {
    rememberRequest({ reference: rfq.reference, bidsToken: rfq.bidsToken, itemCount: rfq.itemCount });
  }
  return rfq;
}
