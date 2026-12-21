const rateLimit = require("express-rate-limit");
const router = require("express").Router();
const validate = require("../middleware/validate");
const noStore = require("../middleware/noStore");
const { requireCustomerAuth } = require("../middleware/requireCustomerAuth");
const {
  register,
  login,
  logout,
  me,
  listRequests,
  getRequest,
  selectBid,
  claimRequest,
} = require("../controllers/customerAccount.controller");
const { registerSchema, loginSchema, claimSchema, referenceParamSchema } = require("../validation/customerAccount.schema");
const { selectBidSchema } = require("../validation/producerBids.schema");

// Account pages hold personal data, so nothing on this router is cached.
router.use(noStore);

// Credential guessing and account creation spam are the specific risks here,
// so these get a tight limit of their own, separate from the general API limit.
const signInLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10 });
const registerLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10 });

router.post("/register", registerLimiter, validate(registerSchema, "body"), register);
router.post("/login", signInLimiter, validate(loginSchema, "body"), login);
router.post("/logout", logout);
router.get("/me", requireCustomerAuth, me);
router.get("/requests", requireCustomerAuth, listRequests);
router.get("/requests/:reference", requireCustomerAuth, validate(referenceParamSchema, "params"), getRequest);
router.post(
  "/requests/:reference/select",
  requireCustomerAuth,
  validate(referenceParamSchema, "params"),
  validate(selectBidSchema, "body"),
  selectBid,
);
router.post("/claim", requireCustomerAuth, validate(claimSchema, "body"), claimRequest);

module.exports = router;
