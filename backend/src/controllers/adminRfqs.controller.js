const asyncHandler = require("../utils/asyncHandler");
const sendSuccess = require("../utils/sendSuccess");
const rfqAdmin = require("../services/rfqAdmin");
const workingItems = require("../services/rfqWorkingItems");
const producerBids = require("../services/producerBids");
const storage = require("../services/storage");
const { serializeRfqSummary, serializeRfqDetail, serializeNote, serializeWorkingItem } = require("../services/serializeAdmin");

// GET /api/v1/admin/rfqs
exports.listRfqs = asyncHandler(async (req, res) => {
  const query = req.validated.query;
  const { rfqs, total } = await rfqAdmin.listRfqs(query);
  const summaries = await Promise.all(
    rfqs.map(async (rfq) => {
      const summary = serializeRfqSummary(rfq);
      // Thumbnail = the first uploaded design, when it is an image.
      const art = (rfq.items || []).flatMap((item) => item.artworks || [])[0];
      summary.thumbnailUrl =
        art && String(art.mimeType || "").startsWith("image/")
          ? await storage.getSignedReadUrl(art.storageKey, { expiresInSeconds: 900 })
          : null;
      return summary;
    }),
  );
  sendSuccess(res, { rfqs: summaries, total, page: query.page, limit: query.limit });
});

// GET /api/v1/admin/rfqs/:id
exports.getRfq = asyncHandler(async (req, res) => {
  const rfq = await rfqAdmin.getRfq(req.validated.params.id);
  sendSuccess(res, { rfq: await serializeRfqDetail(rfq) });
});

// PATCH /api/v1/admin/rfqs/:id
exports.updateRfq = asyncHandler(async (req, res) => {
  const rfq = await rfqAdmin.updateRfq(req.validated.params.id, req.validated.body, req.staffUser);
  sendSuccess(res, { rfq: await serializeRfqDetail(rfq) });
});

// POST /api/v1/admin/rfqs/:id/notes
exports.addNote = asyncHandler(async (req, res) => {
  const note = await rfqAdmin.addNote(req.validated.params.id, req.staffUser, req.validated.body.body);
  sendSuccess(res, { note: serializeNote(note) }, 201);
});

// POST /api/v1/admin/rfqs/:id/items
exports.addItem = asyncHandler(async (req, res) => {
  const rfq = await rfqAdmin.addItem(req.validated.params.id, req.validated.body);
  sendSuccess(res, { rfq: await serializeRfqDetail(rfq) }, 201);
});

// ── Producer bids ──────────────────────────────────────────────────────
// POST /api/v1/admin/rfqs/:id/bids
exports.createBid = asyncHandler(async (req, res) => {
  const rfq = await producerBids.createProducerBid(req.validated.params.id, req.validated.body, req.staffUser);
  sendSuccess(res, { rfq: await serializeRfqDetail(rfq) }, 201);
});

// PATCH /api/v1/admin/rfqs/:id/bids/:bidId
exports.updateBid = asyncHandler(async (req, res) => {
  const { id, bidId } = req.validated.params;
  const rfq = await producerBids.updateProducerBid(id, bidId, req.validated.body, req.staffUser);
  sendSuccess(res, { rfq: await serializeRfqDetail(rfq) });
});

// DELETE /api/v1/admin/rfqs/:id/bids/:bidId
exports.deleteBid = asyncHandler(async (req, res) => {
  const { id, bidId } = req.validated.params;
  const rfq = await producerBids.deleteProducerBid(id, bidId, req.staffUser);
  sendSuccess(res, { rfq: await serializeRfqDetail(rfq) });
});

// POST /api/v1/admin/rfqs/:id/bids-link — issues a new customer link (raw token shown once)
exports.regenerateBidsLink = asyncHandler(async (req, res) => {
  const { rfq, bidsToken } = await producerBids.regenerateBidsLink(req.validated.params.id, req.staffUser);
  sendSuccess(res, { rfq: await serializeRfqDetail(rfq), bidsToken });
});

// ── Working requirement (Phase C) ──────────────────────────────────────
exports.addWorkingItem = asyncHandler(async (req, res) => {
  const list = await workingItems.addWorkingItem(req.validated.params.id, req.staffUser, req.validated.body);
  sendSuccess(res, { workingItems: list.map(serializeWorkingItem) }, 201);
});

exports.updateWorkingItem = asyncHandler(async (req, res) => {
  const { id, itemId } = req.validated.params;
  const list = await workingItems.updateWorkingItem(id, itemId, req.staffUser, req.validated.body);
  sendSuccess(res, { workingItems: list.map(serializeWorkingItem) });
});

exports.removeWorkingItem = asyncHandler(async (req, res) => {
  const { id, itemId } = req.validated.params;
  const list = await workingItems.removeWorkingItem(id, itemId, req.staffUser);
  sendSuccess(res, { workingItems: list.map(serializeWorkingItem) });
});

exports.reorderWorkingItems = asyncHandler(async (req, res) => {
  const list = await workingItems.reorderWorkingItems(
    req.validated.params.id,
    req.validated.body.orderedIds,
    req.staffUser,
  );
  sendSuccess(res, { workingItems: list.map(serializeWorkingItem) });
});
