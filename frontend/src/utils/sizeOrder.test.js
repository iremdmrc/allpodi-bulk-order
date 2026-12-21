import { describe, expect, it } from "vitest";
import { compareSizeLabels } from "./sizeOrder";

describe("compareSizeLabels", () => {
  it("orders letter sizes from smallest to largest", () => {
    expect(["XL", "S", "L", "M"].sort(compareSizeLabels)).toEqual(["S", "M", "L", "XL"]);
  });

  it("orders numeric sizes after letter sizes, in numeric order", () => {
    expect(["10", "8", "XS", "L"].sort(compareSizeLabels)).toEqual(["XS", "L", "8", "10"]);
  });

  it("puts unknown labels last, alphabetically", () => {
    expect(["Kids", "M", "Adult"].sort(compareSizeLabels)).toEqual(["M", "Adult", "Kids"]);
  });
});
