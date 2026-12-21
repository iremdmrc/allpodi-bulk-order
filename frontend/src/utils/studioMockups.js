/**
 * Vector drawings for the Studio and product page, used for a colour that has
 * no product photo yet. The drawing is the garment in that colour (see
 * components/customizer/GarmentMockup.jsx). Products without a drawing here
 * must have a photo for every colour.
 */

/** Which drawing a product uses, keyed by catalogue slug. */
export const MOCKUP_BY_SLUG = {
  "cotton-round-neck": "tshirt",
  "premium-polo": "polo",
  "pullover-hoodie": "hoodie",
  "canvas-tote": "tote",
};

// Print zones on the drawings, in percent of the drawing. The same coordinate
// space CustomizationPreview uses for its zones.
const GARMENT_ZONES = {
  "front-center": { cx: 50, cy: 40, w: 26, h: 20 },
  "left-chest": { cx: 62, cy: 36, w: 10, h: 8 },
  "back-upper": { cx: 50, cy: 32, w: 22, h: 8 },
  "back-center": { cx: 50, cy: 46, w: 36, h: 28 },
};

const TOTE_ZONES = {
  "front-center": { cx: 50, cy: 60, w: 40, h: 36 },
  "back-center": { cx: 50, cy: 60, w: 40, h: 36 },
};

/** Print zones for each drawing, keyed by mockup name. */
export const VECTOR_ZONES = {
  tshirt: GARMENT_ZONES,
  polo: GARMENT_ZONES,
  hoodie: GARMENT_ZONES,
  tote: TOTE_ZONES,
};
