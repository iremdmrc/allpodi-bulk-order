const test = require("node:test");
const assert = require("node:assert/strict");
const { buildCustomerGallery } = require("../src/services/productGallery");

const colorSlugById = new Map([
  ["c-navy", "navy"],
  ["c-white", "white"],
]);

test("each gallery image carries the slug of the colour it shows", () => {
  const images = buildCustomerGallery(
    [
      { id: "a1", type: "GALLERY_FRONT", url: "/navy-front.png", colorId: "c-navy", sortOrder: 1, active: true },
      { id: "a2", type: "GALLERY_FRONT", url: "/white-front.png", colorId: "c-white", sortOrder: 1, active: true },
    ],
    colorSlugById,
  );
  assert.deepEqual(
    images.map((i) => [i.id, i.colorSlug]),
    [
      ["a1", "navy"],
      ["a2", "white"],
    ],
  );
});

test("an image tied to a colour the product no longer offers is left out", () => {
  const images = buildCustomerGallery(
    [
      { id: "a1", type: "GALLERY_FRONT", url: "/grey-front.png", colorId: "c-grey", sortOrder: 1, active: true },
      { id: "a2", type: "GALLERY_FRONT", url: "/shared.png", colorId: null, sortOrder: 2, active: true },
    ],
    colorSlugById,
  );
  assert.deepEqual(images.map((i) => i.id), ["a2"]);
  assert.equal(images[0].colorSlug, null);
});

test("the same photo for two colours is kept once per colour", () => {
  const images = buildCustomerGallery(
    [
      { id: "a1", type: "GALLERY_FRONT", url: "/same.png", colorId: "c-navy", sortOrder: 1, active: true },
      { id: "a2", type: "GALLERY_FRONT", url: "/same.png", colorId: "c-white", sortOrder: 1, active: true },
    ],
    colorSlugById,
  );
  assert.equal(images.length, 2);
});

test("without a colour map, colorSlug is null and nothing is filtered by colour", () => {
  const images = buildCustomerGallery([
    { id: "a1", type: "GALLERY_FRONT", url: "/navy-front.png", colorId: "c-navy", sortOrder: 1, active: true },
  ]);
  assert.equal(images.length, 1);
  assert.equal(images[0].colorSlug, null);
});
