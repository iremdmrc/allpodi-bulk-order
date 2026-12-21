/**
 * RFQ status transition table (Phase 3 §14) — deliberately loose, not a
 * full workflow engine. SALES must follow this table; ADMIN may set any
 * status ("override where reasonable" — full access per Phase 3 §3).
 */
const OPEN_STATES = ["NEW", "IN_PROGRESS", "PENDING_BIDS", "SENT_TO_PRODUCER", "QUOTED", "NEGOTIATING"];

// PENDING_BIDS: producer bids are shown to the customer, who is choosing one.
// SENT_TO_PRODUCER: the customer picked a bid and completed (mock) checkout.
// Both are reached by the bid flow (producerBids.js), with the staff path
// below covering the rest.
const TRANSITIONS = {
  NEW: ["IN_PROGRESS", "PENDING_BIDS", "LOST", "CANCELLED"],
  IN_PROGRESS: ["PENDING_BIDS", "QUOTED", "LOST", "CANCELLED"],
  PENDING_BIDS: ["IN_PROGRESS", "SENT_TO_PRODUCER", "LOST", "CANCELLED"],
  SENT_TO_PRODUCER: ["WON", "LOST", "CANCELLED"],
  QUOTED: ["NEGOTIATING", "WON", "LOST", "CANCELLED"],
  NEGOTIATING: ["QUOTED", "WON", "LOST", "CANCELLED"],
  WON: [],
  LOST: [],
  CANCELLED: [],
};

function isTransitionAllowed(from, to, { override = false } = {}) {
  if (from === to) return true;
  if (override) return true;
  return TRANSITIONS[from]?.includes(to) ?? false;
}

module.exports = { OPEN_STATES, TRANSITIONS, isTransitionAllowed };
