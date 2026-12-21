const asyncHandler = require("../utils/asyncHandler");
const sendSuccess = require("../utils/sendSuccess");
const producerBids = require("../services/producerBids");

// GET /api/v1/bids/:token — the customer's bid request and the bids they may see
exports.getBids = asyncHandler(async (req, res) => {
  const request = await producerBids.getCustomerBids(req.validated.params.token);
  sendSuccess(res, { request });
});

// POST /api/v1/bids/:token/select — mock checkout for the chosen bid
exports.selectBid = asyncHandler(async (req, res) => {
  const request = await producerBids.selectBidByToken(req.validated.params.token, req.validated.body.bidId);
  sendSuccess(res, { request });
});
