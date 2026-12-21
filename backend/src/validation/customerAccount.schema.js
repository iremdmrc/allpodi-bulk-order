const { z } = require("zod");

// Customer passwords: same minimum as staff. Long enough to resist guessing,
// no composition rules that push people toward predictable patterns.
const PASSWORD_MIN = 10;

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid email address.")
  .max(200);

const registerSchema = z
  .object({
    email: emailField,
    password: z
      .string()
      .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters.`)
      .max(200),
    name: z.string().trim().max(120).optional().nullable(),
  })
  .strict();

const loginSchema = z
  .object({
    email: emailField,
    password: z.string().min(1).max(200),
  })
  .strict();

// The bids link token, sent once from the request page to attach a request to
// the signed-in account. Possession of the token is what proves ownership.
const claimSchema = z
  .object({
    bidsToken: z.string().min(10).max(200),
  })
  .strict();

const referenceParamSchema = z
  .object({
    reference: z.string().min(3).max(60),
  })
  .strict();

module.exports = { registerSchema, loginSchema, claimSchema, referenceParamSchema, PASSWORD_MIN };
