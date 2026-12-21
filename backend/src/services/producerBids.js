/**
 * Producer bids: staff enter what each producer quoted, the customer compares
 * them on /bids/:token, picks one, and completes a MOCK checkout. No real
 * payment is taken. The pure rules are in producerBidRules.js.
 */
const crypto = require("node:crypto");
const prisma = require("../lib/prisma");
const ApiError = require("../utils/ApiError");
const { recordActivity, recordStaffActivity } = require("./rfqActivity");
const rfqAdmin = require("./rfqAdmin");
const rules = require("./producerBidRules");
const customerAccountRules = require("./customerAccountRules");
const { generateToken, hashToken } = require("./quoteToken");
const { lockRfq } = require("./rfqRowLock");

const INVALID_BIDS_LINK = "This link is not valid. Please contact us for a new one.";

const CUSTOMER_INCLUDE = {
  items: { orderBy: { sortOrder: "asc" } },
  producerBids: { orderBy: { createdAt: "asc" } },
};

function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}

async function loadRfq(rfqId) {
  const rfq = await prisma.rFQ.findUnique({ where: { id: rfqId } });
  if (!rfq) throw ApiError.notFound("RFQ not found");
  return rfq;
}

// Every write below locks the RFQ row (lockRfq) and reads the status after the
// lock. Otherwise a status read taken before the transaction can be stale by
// the time the write lands, for example after the customer has selected a bid.

// ── Staff ─────────────────────────────────────────────────────────────────

/** Adds a bid. The first bid moves the RFQ to PENDING_BIDS. */
async function createProducerBid(rfqId, input, staffUser) {
  const totalPrice = roundMoney(input.totalPrice);
  try {
    await prisma.$transaction(async (tx) => {
      const rfq = await lockRfq(tx, rfqId);
      if (!rfq) throw ApiError.notFound("RFQ not found");
      if (!rules.canEnterBids(rfq.status)) {
        throw ApiError.badRequest(`Bids cannot be added while the RFQ is ${rfq.status}.`);
      }

      const bid = await tx.producerBid.create({
        data: {
          rfqId,
          producerLabel: input.producerLabel,
          totalPrice,
          currency: rfq.currency,
          leadTimeDays: input.leadTimeDays,
          note: input.note || null,
          createdByUserId: staffUser.id,
        },
      });

      const nextStatus = rules.statusAfterBidAdded(rfq.status);
      if (nextStatus !== rfq.status) {
        await tx.rFQ.update({ where: { id: rfqId }, data: { status: nextStatus } });
        await recordStaffActivity(tx, {
          rfqId,
          type: "STATUS_CHANGED",
          staffUserId: staffUser.id,
          metadata: { from: rfq.status, to: nextStatus, reason: "producer_bid_added" },
        });
      }

      await recordStaffActivity(tx, {
        rfqId,
        type: "PRODUCER_BID_ADDED",
        staffUserId: staffUser.id,
        metadata: { bidId: bid.id, producerLabel: bid.producerLabel, totalPrice },
      });
    });
  } catch (err) {
    if (err.code === "P2002") {
      throw ApiError.conflict("A bid with this producer label already exists for this RFQ.");
    }
    throw err;
  }

  return rfqAdmin.getRfq(rfqId);
}

async function updateProducerBid(rfqId, bidId, patch, staffUser) {
  const data = {};
  if (patch.producerLabel !== undefined) data.producerLabel = patch.producerLabel;
  if (patch.totalPrice !== undefined) data.totalPrice = roundMoney(patch.totalPrice);
  if (patch.leadTimeDays !== undefined) data.leadTimeDays = patch.leadTimeDays;
  if (patch.note !== undefined) data.note = patch.note || null;

  try {
    await prisma.$transaction(async (tx) => {
      const rfq = await lockRfq(tx, rfqId);
      if (!rfq) throw ApiError.notFound("RFQ not found");
      const bid = await tx.producerBid.findFirst({ where: { id: bidId, rfqId } });
      if (!bid) throw ApiError.notFound("Bid not found");
      if (!rules.canEditBid(bid, rfq.status)) {
        throw ApiError.badRequest("This bid can no longer be edited.");
      }
      await tx.producerBid.update({ where: { id: bidId }, data });
      await recordStaffActivity(tx, {
        rfqId,
        type: "PRODUCER_BID_UPDATED",
        staffUserId: staffUser.id,
        metadata: { bidId, changed: Object.keys(data) },
      });
    });
  } catch (err) {
    if (err.code === "P2002") {
      throw ApiError.conflict("A bid with this producer label already exists for this RFQ.");
    }
    throw err;
  }

  return rfqAdmin.getRfq(rfqId);
}

/** Deletes an open bid. If none stay open while PENDING_BIDS, the RFQ returns to IN_PROGRESS. */
async function deleteProducerBid(rfqId, bidId, staffUser) {
  await prisma.$transaction(async (tx) => {
    const rfq = await lockRfq(tx, rfqId);
    if (!rfq) throw ApiError.notFound("RFQ not found");
    const bid = await tx.producerBid.findFirst({ where: { id: bidId, rfqId } });
    if (!bid) throw ApiError.notFound("Bid not found");
    if (!rules.canDeleteBid(bid, rfq.status)) {
      throw ApiError.badRequest("This bid can no longer be removed.");
    }

    await tx.producerBid.delete({ where: { id: bidId } });
    const remainingOpen = await tx.producerBid.count({ where: { rfqId, status: "OPEN" } });

    const nextStatus = rules.statusAfterBidRemoved(rfq.status, remainingOpen);
    if (nextStatus !== rfq.status) {
      await tx.rFQ.update({ where: { id: rfqId }, data: { status: nextStatus } });
      await recordStaffActivity(tx, {
        rfqId,
        type: "STATUS_CHANGED",
        staffUserId: staffUser.id,
        metadata: { from: rfq.status, to: nextStatus, reason: "producer_bid_removed" },
      });
    }

    await recordStaffActivity(tx, {
      rfqId,
      type: "PRODUCER_BID_REMOVED",
      staffUserId: staffUser.id,
      metadata: { bidId, producerLabel: bid.producerLabel },
    });
  });

  return rfqAdmin.getRfq(rfqId);
}

/**
 * Issues a new customer bids link. The previous link stops working at once,
 * because only the hash of the new token is stored. The raw token is
 * returned once, for staff to copy.
 */
async function regenerateBidsLink(rfqId, staffUser) {
  await loadRfq(rfqId);
  const { raw, hash } = generateToken();

  await prisma.$transaction(async (tx) => {
    await tx.rFQ.update({
      where: { id: rfqId },
      data: { bidsAccessTokenHash: hash, bidsAccessTokenCreatedAt: new Date() },
    });
    await recordStaffActivity(tx, {
      rfqId,
      type: "BIDS_LINK_REGENERATED",
      staffUserId: staffUser.id,
      metadata: {},
    });
  });

  return { rfq: await rfqAdmin.getRfq(rfqId), bidsToken: raw };
}

// ── Customer ──────────────────────────────────────────────────────────────

async function findRfqByBidsToken(rawToken) {
  const rfq = await prisma.rFQ.findUnique({
    where: { bidsAccessTokenHash: hashToken(rawToken || "") },
    include: CUSTOMER_INCLUDE,
  });
  if (!rfq) throw ApiError.notFound(INVALID_BIDS_LINK);
  return rfq;
}

function serializeCustomerView(rfq) {
  const items = rfq.items.map((item) => ({
    name: item.productNameSnapshot || item.description || "Custom item",
    colorName: item.colorNameSnapshot || null,
    quantity: item.quantity ?? null,
  }));
  return {
    reference: rfq.reference,
    status: rfq.status,
    currency: rfq.currency,
    createdAt: rfq.createdAt,
    items,
    totalQuantity: items.reduce((sum, item) => sum + (item.quantity || 0), 0),
    bids: rules.bidsVisibleToCustomer(rfq.status, rfq.producerBids).map(rules.serializeCustomerBid),
    checkout: {
      canSelect: rules.canSelectBid(rfq),
      completedAt: rfq.checkoutCompletedAt,
      paymentReference: rfq.paymentReference,
    },
  };
}

async function getCustomerBids(rawToken) {
  return serializeCustomerView(await findRfqByBidsToken(rawToken));
}

/**
 * Mock checkout. The customer picks a bid, and the RFQ moves to
 * SENT_TO_PRODUCER with a fake payment reference. The RFQ row lock means a
 * double click, or two tabs, cannot both complete checkout: the second one
 * waits for the first, then sees the RFQ is no longer PENDING_BIDS.
 */
/** The selection itself, shared by the bids link and the signed-in account. */
async function selectBidForRfq(rfqId, bidId) {
  const paymentReference = `MOCK-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const completedAt = new Date();

  await prisma.$transaction(async (tx) => {
    // Status and bid are read after the lock, so a concurrent staff edit,
    // removal or second selection is seen here rather than missed.
    const fresh = await lockRfq(tx, rfqId);
    if (!fresh) throw ApiError.notFound("Request not found.");
    if (!rules.canSelectBid(fresh)) {
      throw ApiError.conflict("A bid has already been selected for this order.");
    }
    const bid = await tx.producerBid.findFirst({ where: { id: bidId, rfqId } });
    if (!bid) throw ApiError.notFound("This bid is not available.");
    if (bid.status !== "OPEN") throw ApiError.badRequest("This bid is no longer available.");

    await tx.rFQ.update({
      where: { id: rfqId },
      data: { status: "SENT_TO_PRODUCER", checkoutCompletedAt: completedAt, paymentReference },
    });

    await tx.producerBid.update({ where: { id: bid.id }, data: { status: "SELECTED" } });
    await tx.producerBid.updateMany({
      where: { rfqId, status: "OPEN", id: { not: bid.id } },
      data: { status: "NOT_SELECTED" },
    });

    await recordActivity(tx, {
      rfqId,
      type: "BID_SELECTED",
      actorType: "CUSTOMER",
      metadata: {
        bidId: bid.id,
        producerLabel: bid.producerLabel,
        totalPrice: Number(bid.totalPrice),
        paymentReference,
        from: "PENDING_BIDS",
        to: "SENT_TO_PRODUCER",
      },
    });
  });
}

async function selectBidByToken(rawToken, bidId) {
  const rfq = await findRfqByBidsToken(rawToken);
  await selectBidForRfq(rfq.id, bidId);
  return serializeCustomerView(await findRfqByBidsToken(rawToken));
}

// ── Customer account ──────────────────────────────────────────────────────

/** One request, but only if it belongs to this account. Other ids get 404. */
async function getRequestForAccount(customerId, reference) {
  const rfq = await prisma.rFQ.findFirst({
    where: { reference, customerId },
    include: CUSTOMER_INCLUDE,
  });
  if (!rfq) throw ApiError.notFound("Request not found.");
  return serializeCustomerView(rfq);
}

async function selectBidForAccount(customerId, reference, bidId) {
  const rfq = await prisma.rFQ.findFirst({ where: { reference, customerId }, select: { id: true } });
  if (!rfq) throw ApiError.notFound("Request not found.");
  await selectBidForRfq(rfq.id, bidId);
  return getRequestForAccount(customerId, reference);
}

/**
 * Attaches a request to the signed-in account. Possession of its bids link
 * token is the proof. A request already linked to another account is refused.
 */
async function claimRequestForAccount(customerId, rawToken) {
  const rfq = await findRfqByBidsToken(rawToken);
  if (!customerAccountRules.canLinkRequestToCustomer(rfq, customerId)) {
    throw ApiError.conflict("This request is already linked to another account.");
  }
  if (rfq.customerId !== customerId) {
    // The write itself only succeeds while the request is still unlinked, so
    // two accounts claiming at once cannot both win. A request that another
    // account linked in the meantime is refused.
    const { count } = await prisma.rFQ.updateMany({
      where: { id: rfq.id, customerId: null },
      data: { customerId },
    });
    if (count === 0) {
      const current = await prisma.rFQ.findUnique({ where: { id: rfq.id }, select: { customerId: true } });
      if (current?.customerId !== customerId) {
        throw ApiError.conflict("This request is already linked to another account.");
      }
    }
  }
  return getRequestForAccount(customerId, rfq.reference);
}

/** The signed-in customer's requests, newest first, for the account list. */
async function listRequestsForAccount(customerId) {
  const rfqs = await prisma.rFQ.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    include: {
      items: { select: { quantity: true } },
      producerBids: { where: { status: "SELECTED" }, select: { producerLabel: true } },
      _count: { select: { producerBids: true } },
    },
  });
  return rfqs.map((rfq) => ({
    reference: rfq.reference,
    status: rfq.status,
    createdAt: rfq.createdAt,
    itemCount: rfq.items.length,
    totalQuantity: rfq.items.reduce((sum, item) => sum + (item.quantity || 0), 0),
    // Offers entered so far: tells the customer "Awaiting bids" from "Choose a producer".
    bidCount: rfq._count?.producerBids ?? 0,
    chosenProducer: rfq.producerBids[0]?.producerLabel || null,
    checkoutCompletedAt: rfq.checkoutCompletedAt,
  }));
}

module.exports = {
  createProducerBid,
  updateProducerBid,
  deleteProducerBid,
  regenerateBidsLink,
  getCustomerBids,
  selectBidByToken,
  getRequestForAccount,
  selectBidForAccount,
  claimRequestForAccount,
  listRequestsForAccount,
  // exported for tests
  roundMoney,
  serializeCustomerView,
};
