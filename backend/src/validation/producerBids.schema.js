const { z } = require("zod");

// Staff input for one producer bid. The currency is the RFQ's own, so the
// client never sends it.
// Longest producer lead time the staff form accepts, in days.
const MAX_LEAD_TIME_DAYS = 365;

const producerBidFields = {
  producerLabel: z.string().trim().min(1).max(40),
  totalPrice: z.coerce.number().positive().max(100_000_000),
  leadTimeDays: z.coerce.number().int().min(1).max(MAX_LEAD_TIME_DAYS),
  note: z.string().trim().max(500).optional().nullable(),
};

const createProducerBidSchema = z.object(producerBidFields).strict();

const updateProducerBidSchema = z
  .object({
    producerLabel: producerBidFields.producerLabel.optional(),
    totalPrice: producerBidFields.totalPrice.optional(),
    leadTimeDays: producerBidFields.leadTimeDays.optional(),
    note: producerBidFields.note,
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing to update." });

const producerBidParamSchema = z.object({ id: z.string().uuid(), bidId: z.string().uuid() }).strict();

// Customer picks one bid from the bids page.
const selectBidSchema = z.object({ bidId: z.string().uuid() }).strict();

module.exports = {
  createProducerBidSchema,
  updateProducerBidSchema,
  producerBidParamSchema,
  selectBidSchema,
};
