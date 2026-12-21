const router = require("express").Router();
const validate = require("../middleware/validate");
const noStore = require("../middleware/noStore");
const { getBids, selectBid } = require("../controllers/publicBids.controller");
const { tokenParamSchema } = require("../validation/publicQuotes.schema");
const { selectBidSchema } = require("../validation/producerBids.schema");

// The token is in the URL, so nothing on this surface may be cached.
router.use(noStore);

router.get("/:token", validate(tokenParamSchema, "params"), getBids);
router.post("/:token/select", validate(tokenParamSchema, "params"), validate(selectBidSchema, "body"), selectBid);

module.exports = router;
