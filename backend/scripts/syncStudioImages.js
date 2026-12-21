#!/usr/bin/env node
/**
 * Brings the Try Your Logo (Studio) photos in line with the photo files that
 * already live under frontend/public/images/products/.
 *
 *   - Adds BACK print zones and back photos, so the Studio can show the back of
 *     the garment and a customer can put artwork on it.
 *   - Adds a photo for each colour of the corporate bottle (photos of one steel
 *     bottle, recoloured; see images/products/bottle/ATTRIBUTION.md). The old
 *     drawn bottle rows are switched off, not deleted.
 *   - Adds a front illustration for each welcome kit colour
 *     (frontend/public/images/products/kit/). A placeholder until real
 *     photography arrives from the admin Images tab. The old "Replace in admin
 *     Images tab" placeholder rows are switched off, not deleted.
 *   - Sets the front zone of the bottle and kit so the logo sits on the
 *     product body.
 *   - Adds the polo and tote colours that had only a drawing, as recoloured
 *     photos of the navy shot (see FRONT_PHOTOS), plus the back photos for them.
 *
 * Idempotent: a second run finds the rows and zones it made and changes nothing.
 *
 * Usage:
 *   node scripts/syncStudioImages.js           # dry run: prints the plan, writes nothing
 *   node scripts/syncStudioImages.js --apply   # writes to the database in DATABASE_URL
 *
 * Refuses to run when NODE_ENV=production.
 */
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const prisma = require("../src/lib/prisma");

const APPLY = process.argv.includes("--apply");

const COLOUR_LABEL = {
  white: "White",
  navy: "Navy",
  charcoal: "Charcoal",
  melange: "Grey melange",
  sand: "Sand",
  maroon: "Maroon",
};

// Back print zones, in percent of the photo. Same framing the static Studio
// photo set was calibrated with (data/productAssets.js).
const BACK_ZONES = {
  "cotton-round-neck": [
    { placementKey: "back-upper", label: "Upper Back", cx: 50, cy: 33, width: 14, height: 6.5 },
    { placementKey: "back-center", label: "Center Back", cx: 50, cy: 46, width: 24, height: 17 },
  ],
  "premium-polo": [
    { placementKey: "back-upper", label: "Upper Back", cx: 50, cy: 33, width: 13, height: 6 },
    { placementKey: "back-center", label: "Center Back", cx: 50, cy: 46, width: 22, height: 16 },
  ],
  "canvas-tote": [
    { placementKey: "back-center", label: "Center Back", cx: 50, cy: 56, width: 28, height: 22 },
  ],
};

// Back photos that already exist on disk, keyed by colour slug.
const BACK_PHOTOS = {
  "cotton-round-neck": {
    white: "/images/products/tshirt/white-back.png",
    navy: "/images/products/tshirt/navy-back.png",
    charcoal: "/images/products/tshirt/charcoal-back.png",
    melange: "/images/products/tshirt/melange-back.png",
    sand: "/images/products/tshirt/sand-back.png",
  },
  "premium-polo": {
    navy: "/images/products/polo/navy-back.png",
    white: "/images/products/polo/white-back.png",
    charcoal: "/images/products/polo/charcoal-back.png",
    maroon: "/images/products/polo/maroon-back.png",
    sand: "/images/products/polo/sand-back.png",
  },
  "canvas-tote": {
    sand: "/images/products/tote/sand-back.png",
    navy: "/images/products/tote/navy-back.png",
    charcoal: "/images/products/tote/charcoal-back.png",
  },
};

// Front photos for the colours that are the same product in another colour.
// Each is the navy photo (the sand photo for the tote) recoloured, so the folds
// and shading match the original shot.
const FRONT_PHOTOS = {
  "premium-polo": {
    charcoal: "/images/products/polo/charcoal-front.png",
    maroon: "/images/products/polo/maroon-front.png",
    sand: "/images/products/polo/sand-front.png",
  },
  "canvas-tote": {
    navy: "/images/products/tote/navy-front.png",
    charcoal: "/images/products/tote/charcoal-front.png",
  },
  "corporate-bottle": {
    white: "/images/products/bottle/white-front.png",
    navy: "/images/products/bottle/navy-front.png",
    charcoal: "/images/products/bottle/charcoal-front.png",
  },
};

// Front print zones for products whose photo was calibrated on the body of
// the bottle, in percent of the photo.
const FRONT_ZONES = {
  "corporate-bottle": { cx: 47, cy: 55, width: 22, height: 20 },
};

// Front illustrations for products that had only the placeholder image.
const ILLUSTRATED_FRONTS = {
  "welcome-kit": {
    folder: "kit",
    colours: ["sand", "navy"],
    zone: { cx: 50, cy: 60, width: 40, height: 26 },
  },
};

const PLACEHOLDER_PREFIX = "data:";

function plan(message) {
  console.log(`  ${message}`);
}

async function requireProduct(slug) {
  const product = await prisma.product.findUnique({ where: { slug }, select: { id: true, slug: true } });
  if (!product) throw new Error(`Product "${slug}" not found in this database.`);
  return product;
}

async function requireColour(slug) {
  const colour = await prisma.color.findUnique({ where: { slug }, select: { id: true, slug: true } });
  if (!colour) throw new Error(`Colour "${slug}" not found in this database.`);
  return colour;
}

async function ensureZone(productId, zone) {
  const existing = await prisma.placementZone.findFirst({
    where: { productId, view: "BACK", placementKey: zone.placementKey, colorId: null },
  });
  const geometry = { cx: zone.cx, cy: zone.cy, width: zone.width, height: zone.height };
  if (!existing) {
    plan(`create BACK zone ${zone.placementKey} (${zone.cx}, ${zone.cy}) ${zone.width}x${zone.height}`);
    if (APPLY) {
      await prisma.placementZone.create({
        data: { productId, colorId: null, view: "BACK", placementKey: zone.placementKey, label: zone.label, active: true, ...geometry },
      });
    }
    return;
  }
  const same = Number(existing.cx) === zone.cx && Number(existing.cy) === zone.cy &&
    Number(existing.width) === zone.width && Number(existing.height) === zone.height;
  if (same) return;
  plan(`update BACK zone ${zone.placementKey} to (${zone.cx}, ${zone.cy}) ${zone.width}x${zone.height}`);
  if (APPLY) await prisma.placementZone.update({ where: { id: existing.id }, data: geometry });
}

async function ensureAsset(productId, colourId, type, url, alt, sortOrder) {
  const existing = await prisma.productAsset.findFirst({ where: { productId, colorId: colourId, type, url } });
  if (existing) {
    if (existing.active) return;
    plan(`re-activate ${type} ${url}`);
    if (APPLY) await prisma.productAsset.update({ where: { id: existing.id }, data: { active: true } });
    return;
  }
  plan(`create ${type} ${url}`);
  if (APPLY) {
    await prisma.productAsset.create({
      data: { productId, colorId: colourId, type, storageKey: null, url, alt, sortOrder, active: true, supportsArtworkOverlay: false },
    });
  }
}

const PRODUCT_NOUN = {
  "cotton-round-neck": "round neck T-shirt",
  "premium-polo": "polo T-shirt",
  "canvas-tote": "canvas tote bag",
  "corporate-bottle": "corporate bottle",
  "welcome-kit": "welcome kit",
};

// Products whose drawn (SVG) front rows are replaced by real photos. The rows
// are switched off, not deleted.
const REPLACED_ILLUSTRATIONS = ["corporate-bottle"];

async function retireIllustrations(slug) {
  const product = await requireProduct(slug);
  plan(`${slug}: switch off drawn front images`);
  const drawn = await prisma.productAsset.findMany({
    where: {
      productId: product.id,
      type: { in: ["CUSTOMIZATION_FRONT", "GALLERY_FRONT"] },
      url: { endsWith: ".svg" },
      active: true,
    },
    select: { id: true, type: true, url: true },
  });
  for (const row of drawn) {
    plan(`switch off ${row.type} ${row.url}`);
    if (APPLY) await prisma.productAsset.update({ where: { id: row.id }, data: { active: false } });
  }
}

async function syncFrontZone(slug, spec) {
  const product = await requireProduct(slug);
  const zone = await prisma.placementZone.findFirst({
    where: { productId: product.id, view: "FRONT", placementKey: "front-center", colorId: null },
  });
  if (!zone) {
    plan(`${slug}: no shared FRONT front-center zone found; nothing to move`);
    return;
  }
  const geometry = { cx: spec.cx, cy: spec.cy, width: spec.width, height: spec.height };
  const same = Number(zone.cx) === geometry.cx && Number(zone.cy) === geometry.cy &&
    Number(zone.width) === geometry.width && Number(zone.height) === geometry.height;
  if (!same) {
    plan(`${slug}: move FRONT zone to (${geometry.cx}, ${geometry.cy}) ${geometry.width}x${geometry.height}`);
    if (APPLY) await prisma.placementZone.update({ where: { id: zone.id }, data: geometry });
  }
}

function altFor(slug, colourSlug, view) {
  return `${COLOUR_LABEL[colourSlug]} ${PRODUCT_NOUN[slug]}, ${view}`;
}

async function syncBackPrint(slug) {
  const product = await requireProduct(slug);
  plan(`${slug}: back print`);
  for (const zone of BACK_ZONES[slug] || []) await ensureZone(product.id, zone);

  for (const [colourSlug, url] of Object.entries(BACK_PHOTOS[slug] || {})) {
    const colour = await requireColour(colourSlug);
    const alt = altFor(slug, colourSlug, "back, no branding");
    await ensureAsset(product.id, colour.id, "CUSTOMIZATION_BACK", url, alt, 2);
    await ensureAsset(product.id, colour.id, "GALLERY_BACK", url, alt, 2);
  }
}

async function syncFrontPhotos(slug) {
  const product = await requireProduct(slug);
  plan(`${slug}: front photos`);
  for (const [colourSlug, url] of Object.entries(FRONT_PHOTOS[slug] || {})) {
    const colour = await requireColour(colourSlug);
    const alt = altFor(slug, colourSlug, "front");
    await ensureAsset(product.id, colour.id, "CUSTOMIZATION_FRONT", url, alt, 1);
    await ensureAsset(product.id, colour.id, "GALLERY_FRONT", url, alt, 1);
  }
}

async function syncIllustratedFront(slug, spec) {
  const product = await requireProduct(slug);
  plan(`${slug}: front illustrations and zone`);

  // Switch off the placeholder photo rows (shared, no colour). Kept, not deleted.
  const placeholders = await prisma.productAsset.findMany({
    where: { productId: product.id, type: "CUSTOMIZATION_FRONT", colorId: null, url: { startsWith: PLACEHOLDER_PREFIX }, active: true },
    select: { id: true },
  });
  for (const row of placeholders) {
    plan(`switch off placeholder CUSTOMIZATION_FRONT ${row.id}`);
    if (APPLY) await prisma.productAsset.update({ where: { id: row.id }, data: { active: false } });
  }

  for (const colourSlug of spec.colours) {
    const colour = await requireColour(colourSlug);
    const url = `/images/products/${spec.folder}/${colourSlug}-front.svg`;
    const alt = `${COLOUR_LABEL[colourSlug]} ${slug === "corporate-bottle" ? "corporate bottle" : "welcome kit"}, front (illustration)`;
    await ensureAsset(product.id, colour.id, "GALLERY_FRONT", url, alt, 1);
    await ensureAsset(product.id, colour.id, "CUSTOMIZATION_FRONT", url, alt, 1);
  }

  await syncFrontZone(slug, spec.zone);
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.error("[studio-images] Refusing to run: NODE_ENV=production.");
    process.exitCode = 1;
    return;
  }
  let target = "(DATABASE_URL not set)";
  try {
    const u = new URL(process.env.DATABASE_URL || "");
    target = `${u.hostname}:${u.port || "5432"}${u.pathname}`;
  } catch {
    // leave the fallback message
  }
  console.log(`[studio-images] Target database: ${target}`);
  console.log(`[studio-images] Mode: ${APPLY ? "APPLY — will write" : "DRY RUN — no writes (pass --apply to write)"}`);

  for (const slug of Object.keys(BACK_ZONES)) await syncBackPrint(slug);
  for (const slug of Object.keys(FRONT_PHOTOS)) await syncFrontPhotos(slug);
  for (const slug of REPLACED_ILLUSTRATIONS) await retireIllustrations(slug);
  for (const [slug, geometry] of Object.entries(FRONT_ZONES)) await syncFrontZone(slug, geometry);
  for (const [slug, spec] of Object.entries(ILLUSTRATED_FRONTS)) await syncIllustratedFront(slug, spec);

  console.log(APPLY ? "[studio-images] Done." : "[studio-images] Dry run complete. Nothing was written.");
}

main()
  .catch((err) => {
    console.error("[studio-images] Failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
