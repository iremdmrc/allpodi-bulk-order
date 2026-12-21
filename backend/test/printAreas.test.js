const test = require("node:test");
const assert = require("node:assert/strict");
const { assertPrintAreaArtwork, assertPrintAreaZoneKey } = require("../src/services/printAreas");

const ART = "11111111-1111-4111-8111-111111111111";

test("accepts items with no extra areas", () => {
  assert.doesNotThrow(() => assertPrintAreaArtwork([{ quantity: 15 }]));
});

test("accepts a selected extra area that has artwork", () => {
  assert.doesNotThrow(() =>
    assertPrintAreaArtwork([
      { quantity: 15, customizationData: { pocket: { enabled: true, placementKey: "pocket", artworkAssetId: ART } } },
    ]),
  );
});

test("rejects a selected extra area with no artwork, naming the area", () => {
  assert.throws(
    () =>
      assertPrintAreaArtwork([
        { quantity: 15, customizationData: { leftSleeve: { enabled: true, placementKey: "left-sleeve" } } },
      ]),
    (err) => err.statusCode === 400 && err.message === "Artwork is required for the Left Sleeve print area.",
  );
});

test("ignores extra areas that are not enabled", () => {
  assert.doesNotThrow(() =>
    assertPrintAreaArtwork([
      { quantity: 15, customizationData: { rightSleeve: { enabled: false } } },
    ]),
  );
});

test("does not require artwork for front or back", () => {
  assert.doesNotThrow(() =>
    assertPrintAreaArtwork([{ quantity: 15, customizationData: { front: { enabled: true, placementKey: "front-center" } } }]),
  );
});

test("print-area zone views accept their fixed placement key", () => {
  assert.doesNotThrow(() => assertPrintAreaZoneKey("POCKET", "pocket"));
  assert.doesNotThrow(() => assertPrintAreaZoneKey("RIGHT_SLEEVE", "right-sleeve"));
  assert.doesNotThrow(() => assertPrintAreaZoneKey("LEFT_SLEEVE", "left-sleeve"));
});

test("print-area zone views reject any other placement key", () => {
  assert.throws(
    () => assertPrintAreaZoneKey("LEFT_SLEEVE", "sleeve"),
    (err) => err.statusCode === 400 && err.message === 'A LEFT_SLEEVE zone must use the placement key "left-sleeve".',
  );
});

test("front and back zones keep any placement key", () => {
  assert.doesNotThrow(() => assertPrintAreaZoneKey("FRONT", "front-left-chest"));
  assert.doesNotThrow(() => assertPrintAreaZoneKey("BACK", "back-center"));
});
