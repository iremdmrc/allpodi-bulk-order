import { describe, expect, it } from "vitest";
import { buildApiUrl } from "./http.js";

describe("buildApiUrl", () => {
  it("builds a URL from an absolute base", () => {
    expect(buildApiUrl("https://api.example.com/api/v1", "/products")).toBe(
      "https://api.example.com/api/v1/products",
    );
  });

  it("accepts a relative base without throwing", () => {
    expect(buildApiUrl("/api/v1", "/products")).toBe("/api/v1/products");
  });

  it("adds query params and skips empty values", () => {
    expect(
      buildApiUrl("/api/v1", "/products", { category: "bags", q: "", page: 2, extra: undefined }),
    ).toBe("/api/v1/products?category=bags&page=2");
  });

  it("omits the question mark when there are no params", () => {
    expect(buildApiUrl("/api/v1", "/products", {})).toBe("/api/v1/products");
  });
});
