import { describe, expect, it } from "vitest";
import { customerStatusLabel, safeNextPath } from "./requestDisplay";

describe("customerStatusLabel", () => {
  it("says Awaiting bids while a pending request has no offers", () => {
    expect(customerStatusLabel("PENDING_BIDS", 0)).toBe("Awaiting bids");
  });

  it("says Choose a producer once a pending request has offers", () => {
    expect(customerStatusLabel("PENDING_BIDS", 2)).toBe("Choose a producer");
  });

  it("uses the normal label for every other status", () => {
    expect(customerStatusLabel("SENT_TO_PRODUCER", 2)).toBe("Order placed");
    expect(customerStatusLabel("NEW", 0)).toBe("Received");
  });
});

describe("safeNextPath", () => {
  it("keeps a same-site path", () => {
    expect(safeNextPath("/bids/abc123")).toBe("/bids/abc123");
    expect(safeNextPath("/account/requests/PL-RQ-1")).toBe("/account/requests/PL-RQ-1");
  });

  it("drops anything that could leave the site", () => {
    expect(safeNextPath("//evil.example/steal")).toBeNull();
    expect(safeNextPath("https://evil.example")).toBeNull();
    expect(safeNextPath("/\\evil.example")).toBeNull();
    expect(safeNextPath("javascript:alert(1)")).toBeNull();
  });

  it("returns null for missing or non-string values", () => {
    expect(safeNextPath(null)).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
    expect(safeNextPath(42)).toBeNull();
  });
});
