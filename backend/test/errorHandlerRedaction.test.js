const test = require("node:test");
const assert = require("node:assert/strict");
const errorHandler = require("../src/middleware/errorHandler");

// Runs fn with console.error captured, and returns everything it logged.
function captureConsoleError(fn) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => lines.push(args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" "));
  try {
    fn();
  } finally {
    console.error = original;
  }
  return lines.join("\n");
}

function fakeRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

// Runs the handler in production mode, as the deployed server does.
function handleInProduction(err, req) {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const res = fakeRes();
    const logged = captureConsoleError(() => errorHandler(err, req, res, () => {}));
    return { res, logged };
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
}

test("errorHandler: an unexpected error on a bids route does not log the bids token", () => {
  const { res, logged } = handleInProduction(new Error("boom"), {
    method: "POST",
    path: "/api/v1/bids/SECRET-BIDS-TOKEN/select",
  });

  assert.equal(res.statusCode, 500);
  assert.ok(!logged.includes("SECRET-BIDS-TOKEN"), "the raw bids token must not reach the log");
  assert.ok(logged.includes("/api/v1/bids/[redacted]/select"), "the path shape is kept for debugging");
});

test("errorHandler: an unexpected error on a quote route does not log the quote token", () => {
  const { logged } = handleInProduction(new Error("boom"), {
    method: "GET",
    path: "/api/v1/quotes/SECRET-QUOTE-TOKEN",
  });

  assert.ok(!logged.includes("SECRET-QUOTE-TOKEN"), "the raw quote token must not reach the log");
  assert.ok(logged.includes("/api/v1/quotes/[redacted]"));
});

test("errorHandler: a database connection error on a bids route does not log the bids token", () => {
  const err = Object.assign(new Error("connect failed"), { code: "P1001" });
  const { res, logged } = handleInProduction(err, {
    method: "GET",
    path: "/api/v1/bids/SECRET-BIDS-TOKEN",
  });

  assert.equal(res.statusCode, 503);
  assert.ok(!logged.includes("SECRET-BIDS-TOKEN"));
});
