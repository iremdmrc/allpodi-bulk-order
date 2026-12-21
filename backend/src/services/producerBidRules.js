/**
 * Pure rules for producer bids — no database access, so they can be unit
 * tested directly. The DB-touching flow lives in producerBids.js.
 *
 * Flow: staff enter bids while the RFQ is still being worked on. The first
 * bid moves the RFQ to PENDING_BIDS, and bids are then visible to the
 * customer. The customer selects one bid and completes a mock checkout,
 * which moves the RFQ to SENT_TO_PRODUCER. The other bids become
 * NOT_SELECTED.
 */

// RFQ states in which staff may add or edit bids.
const BID_ENTRY_STATUSES = ["NEW", "IN_PROGRESS", "PENDING_BIDS"];

function canEnterBids(rfqStatus) {
  return BID_ENTRY_STATUSES.includes(rfqStatus);
}

function canEditBid(bid, rfqStatus) {
  return bid.status === "OPEN" && canEnterBids(rfqStatus);
}

function canDeleteBid(bid, rfqStatus) {
  return canEditBid(bid, rfqStatus);
}

/** Status after a bid is added: the first bid starts the customer-facing stage. */
function statusAfterBidAdded(rfqStatus) {
  return rfqStatus === "NEW" || rfqStatus === "IN_PROGRESS" ? "PENDING_BIDS" : rfqStatus;
}

/**
 * Status after a bid is deleted. With no open bids left, the customer has
 * nothing to pick, so the RFQ goes back to IN_PROGRESS.
 */
function statusAfterBidRemoved(rfqStatus, remainingOpenBids) {
  if (rfqStatus === "PENDING_BIDS" && remainingOpenBids === 0) return "IN_PROGRESS";
  return rfqStatus;
}

/** Whether the customer may pick a bid right now. */
function canSelectBid(rfq) {
  return rfq.status === "PENDING_BIDS" && !rfq.checkoutCompletedAt;
}

/**
 * Bids the customer may see. While choosing, the open bids are shown. After
 * checkout, only the bid that was selected is shown. Other states show none.
 */
function bidsVisibleToCustomer(rfqStatus, bids) {
  if (rfqStatus === "PENDING_BIDS") return bids.filter((bid) => bid.status === "OPEN");
  if (rfqStatus === "SENT_TO_PRODUCER") return bids.filter((bid) => bid.status === "SELECTED");
  return [];
}

/** Shape of one bid as the customer sees it. No internal ids or creator fields. */
function serializeCustomerBid(bid) {
  return {
    id: bid.id,
    producerLabel: bid.producerLabel,
    totalPrice: Number(bid.totalPrice),
    currency: bid.currency,
    leadTimeDays: bid.leadTimeDays,
    note: bid.note,
    status: bid.status,
  };
}

module.exports = {
  BID_ENTRY_STATUSES,
  canEnterBids,
  canEditBid,
  canDeleteBid,
  statusAfterBidAdded,
  statusAfterBidRemoved,
  canSelectBid,
  bidsVisibleToCustomer,
  serializeCustomerBid,
};
