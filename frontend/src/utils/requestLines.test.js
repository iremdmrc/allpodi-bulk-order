import { describe, expect, it } from "vitest";
import { evenSplit, lineTotal, sumSizes, validateRequestLines } from "./requestLines";

describe("evenSplit", () => {
  it("splits a total as evenly as whole pieces allow", () => {
    expect(evenSplit(15, ["S", "M", "L", "XL", "XXL"])).toEqual({ S: 3, M: 3, L: 3, XL: 3, XXL: 3 });
    expect(evenSplit(16, ["S", "M", "L"])).toEqual({ S: 6, M: 5, L: 5 });
  });

  it("returns an empty split for products without sizes", () => {
    expect(evenSplit(15, [])).toEqual({});
  });

  it("always sums back to the total", () => {
    expect(sumSizes(evenSplit(47, ["S", "M", "L", "XL"]))).toBe(47);
  });
});

describe("lineTotal and sumSizes", () => {
  it("adds up the quantity of every line", () => {
    expect(lineTotal([{ quantity: 8 }, { quantity: 9 }])).toBe(17);
    expect(lineTotal([])).toBe(0);
  });

  it("adds up a size payload and ignores empty values", () => {
    expect(sumSizes({ S: 3, M: 2 })).toBe(5);
    expect(sumSizes(null)).toBe(0);
  });
});

describe("validateRequestLines", () => {
  const black15 = { colorKey: "black", quantity: 15, sizes: { S: 15 } };

  it("accepts one line that meets the 15-piece minimum", () => {
    expect(validateRequestLines([black15])).toBeNull();
  });

  it("rejects a request under 15 pieces in total", () => {
    const small = { colorKey: "black", quantity: 10, sizes: null };
    expect(validateRequestLines([small])).toMatch(/Minimum order is 15 pieces in total \(currently 10\)/);
  });

  it("counts the minimum across every colour line", () => {
    const lines = [
      { colorKey: "black", quantity: 8, sizes: null },
      { colorKey: "white", quantity: 8, sizes: null },
    ];
    expect(validateRequestLines(lines)).toBeNull();
  });

  it("rejects the same colour twice", () => {
    const lines = [black15, { colorKey: "black", quantity: 15, sizes: { M: 15 } }];
    expect(validateRequestLines(lines)).toMatch(/Each colour can appear only once/);
  });

  it("rejects a size split that does not add up to the line quantity", () => {
    const bad = { colorKey: "black", quantity: 15, sizes: { S: 5, M: 5 } };
    expect(validateRequestLines([bad])).toMatch(/Split the 15 pieces across the sizes first \(10 assigned\)/);
  });

  it("accepts a line without a size split", () => {
    expect(validateRequestLines([{ colorKey: "white", quantity: 20, sizes: null }])).toBeNull();
  });

  it("rejects an empty request", () => {
    expect(validateRequestLines([])).toMatch(/at least one colour/);
  });

  it("honours a custom minimum", () => {
    const small = [{ colorKey: "black", quantity: 5, sizes: null }];
    expect(validateRequestLines(small, { minTotal: 0 })).toBeNull();
  });

  it("accepts different sizes from different colours when the request reaches 15", () => {
    const lines = [
      { colorKey: "navy", quantity: 3, sizes: { S: 3 } },
      { colorKey: "white", quantity: 5, sizes: { M: 2, L: 3 } },
      { colorKey: "black", quantity: 7, sizes: { XL: 7 } },
    ];
    expect(validateRequestLines(lines)).toBeNull();
  });

  it("still rejects a colour whose sizes do not match its quantity", () => {
    const lines = [
      { colorKey: "navy", quantity: 3, sizes: { S: 3 } },
      { colorKey: "white", quantity: 12, sizes: { M: 2 } },
    ];
    expect(validateRequestLines(lines)).toMatch(/Split the 12 pieces across the sizes first \(2 assigned\)/);
  });
});
