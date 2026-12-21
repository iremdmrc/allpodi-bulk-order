const test = require("node:test");
const assert = require("node:assert/strict");
const { redactPath } = require("../src/middleware/requestLogger");

test("redactPath: quote and bids tokens are removed from logged paths", () => {
  assert.equal(redactPath("/api/v1/quotes/abc123TOKEN"), "/api/v1/quotes/[redacted]");
  assert.equal(redactPath("/api/v1/quotes/abc123TOKEN/pdf"), "/api/v1/quotes/[redacted]/pdf");
  assert.equal(redactPath("/api/v1/bids/abc123TOKEN"), "/api/v1/bids/[redacted]");
  assert.equal(redactPath("/api/v1/bids/abc123TOKEN/select"), "/api/v1/bids/[redacted]/select");
});

test("redactPath: other paths are left alone", () => {
  assert.equal(redactPath("/api/v1/products"), "/api/v1/products");
  assert.equal(redactPath("/api/v1/rfqs"), "/api/v1/rfqs");
  assert.equal(redactPath("/api/v1/admin/rfqs/abc/bids"), "/api/v1/admin/rfqs/abc/bids");
});
