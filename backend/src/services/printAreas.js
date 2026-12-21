/**
 * Print areas beyond front and back (chest/pocket and both sleeves). Each one
 * is only useful with its own artwork, so a selected area must carry an
 * artworkAssetId. Front and back keep their existing optional behaviour.
 */
const ApiError = require("../utils/ApiError");

const REQUIRED_ARTWORK_AREAS = [
  { key: "pocket", label: "Chest / Pocket" },
  { key: "rightSleeve", label: "Right Sleeve" },
  { key: "leftSleeve", label: "Left Sleeve" },
];

function assertPrintAreaArtwork(items) {
  for (const item of items) {
    const data = item.customizationData;
    if (!data) continue;
    for (const area of REQUIRED_ARTWORK_AREAS) {
      const side = data[area.key];
      if (side?.enabled && !side.artworkAssetId) {
        throw ApiError.badRequest(`Artwork is required for the ${area.label} print area.`);
      }
    }
  }
}

/**
 * Placement zone views for the print areas. Their placement key is fixed,
 * because the studio sends these exact keys with the customer's choice.
 */
const PRINT_AREA_ZONE_KEYS = {
  POCKET: "pocket",
  RIGHT_SLEEVE: "right-sleeve",
  LEFT_SLEEVE: "left-sleeve",
};

function assertPrintAreaZoneKey(view, placementKey) {
  const fixed = PRINT_AREA_ZONE_KEYS[view];
  if (fixed && placementKey !== fixed) {
    throw ApiError.badRequest(`A ${view} zone must use the placement key "${fixed}".`);
  }
}

module.exports = { REQUIRED_ARTWORK_AREAS, assertPrintAreaArtwork, PRINT_AREA_ZONE_KEYS, assertPrintAreaZoneKey };
