const { z } = require("zod");
const { contactSchema, submissionEnvelopeSchema } = require("./common.schema");

// Where the artwork sits on the product photo, from the studio's drag, size and
// rotation controls. `cx`/`cy` is the centre in percent of the photo; `scale`
// multiplies the placement zone's size; `rotation` turns the artwork in degrees
// (negative = anticlockwise), up to a full turn either way. Missing values fall
// back to the zone / no turn.
const logoPositionSchema = z
  .object({
    cx: z.number().min(0).max(100).optional(),
    cy: z.number().min(0).max(100).optional(),
    scale: z.number().min(0.2).max(3).optional(),
    rotation: z.number().min(-180).max(180).optional(),
  })
  .strict();

const customizationSideSchema = z.object({
  enabled: z.boolean(),
  placementKey: z.string().trim().min(1).max(80).optional(),
  artworkAssetId: z.string().uuid().optional(),
  position: logoPositionSchema.optional(),
});

const rfqItemSchema = z
  .object({
    productId: z.string().trim().min(1).max(200).optional(), // catalogue product slug
    description: z.string().trim().min(1).max(300).optional(), // described/custom item
    colorId: z.string().trim().min(1).max(100).optional(), // color slug
    variantId: z.string().trim().min(1).max(100).optional(), // variant code
    quantity: z.coerce.number().int().positive().max(1_000_000).optional(),
    // Apparel: how the quantity splits across the sizes, e.g. { S: 5, M: 10 }.
    sizes: z
      .record(z.string().trim().min(1).max(20), z.coerce.number().int().min(0).max(1_000_000))
      .optional(),
    customizationData: z
      .object({
        front: customizationSideSchema.optional(),
        back: customizationSideSchema.optional(),
        pocket: customizationSideSchema.optional(),
        rightSleeve: customizationSideSchema.optional(),
        leftSleeve: customizationSideSchema.optional(),
      })
      .optional(),
  })
  .strict()
  .refine((item) => Boolean(item.productId) || Boolean(item.description), {
    message: "Each item needs either a catalogue product or a description.",
    path: ["productId"],
  })
  .refine(
    (item) =>
      !item.sizes ||
      item.quantity === undefined ||
      Object.values(item.sizes).reduce((sum, count) => sum + count, 0) === item.quantity,
    { message: "The sizes must add up to the item quantity.", path: ["sizes"] },
  );

const createRfqSchema = z
  .object({
    contact: contactSchema,
    message: z.string().trim().max(2000).optional().or(z.literal("")),
    deliveryCity: z.string().trim().max(100).optional().or(z.literal("")),
    deliveryPin: z.string().trim().max(12).optional().or(z.literal("")),
    // Kit Builder / conceptual-collection requirements that don't map to a
    // discrete RFQItem — free-form by design, see Phase 2 §17.
    requirementData: z.record(z.string(), z.any()).optional(),
    items: z.array(rfqItemSchema).min(1, "Add at least one item").max(50),
    ...submissionEnvelopeSchema,
  })
  .strict();

module.exports = { createRfqSchema, rfqItemSchema };
