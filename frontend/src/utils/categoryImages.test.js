import { describe, expect, it } from "vitest";
import { mergeCategoriesWithRealData } from "./categoryImages.js";

const curated = [
  { id: "tshirts", targetCategory: "tshirts", art: "tshirt", photo: "/images/categories/apparel.jpg" },
  { id: "bottles", targetCategory: "bottles", art: "bottle" },
  { id: "gift-kits", targetCategory: "kits", art: "kit" },
];

describe("mergeCategoriesWithRealData", () => {
  it("prefers the image uploaded to the backend category", () => {
    const real = [{ slug: "tshirts", name: "T-Shirts", image: { url: "https://cdn.example/t.jpg", alt: "Tees" } }];
    const [tshirts] = mergeCategoriesWithRealData(curated, real);
    expect(tshirts.image).toBe("https://cdn.example/t.jpg");
    expect(tshirts.alt).toBe("Tees");
    expect(tshirts.name).toBe("T-Shirts");
  });

  it("falls back to the bundled photo when the backend has no image", () => {
    const real = [{ slug: "tshirts", name: "T-Shirts", image: null }];
    const [tshirts] = mergeCategoriesWithRealData(curated, real);
    expect(tshirts.image).toBe("/images/categories/apparel.jpg");
    expect(tshirts.alt).toBe("T-Shirts");
  });

  it("keeps the vector illustration when there is neither a backend image nor a photo", () => {
    const real = [{ slug: "bottles", name: "Bottles & Drinkware", image: null }];
    const [, bottles] = mergeCategoriesWithRealData(curated, real);
    expect(bottles.image).toBeNull();
    expect(bottles.art).toBe("bottle");
  });

  it("uses the curated id as the label when the category is not loaded yet", () => {
    const [, , kits] = mergeCategoriesWithRealData(curated, []);
    expect(kits.name).toBe("gift-kits");
    expect(kits.image).toBeNull();
  });
});
