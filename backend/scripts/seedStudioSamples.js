#!/usr/bin/env node
/**
 * Adds the hoodie and the baseball cap as Try Your Logo (Studio) products, so the
 * Studio has a T-shirt, a hoodie and a cap, as the brief asks.
 *
 *   - Pullover hoodie (PL-HD-001): navy photos from frontend/public/images/products/hoodie/.
 *     Only navy has a photo, so it is the only colour offered.
 *   - Structured baseball cap (PL-CP-001): navy and white. There are no cap photos,
 *     so these are flat placeholder drawings (images/products/cap/*.svg). Replace
 *     them with photos from the admin Images tab when they exist.
 *   - Creates the "hoodies" and "caps" categories if they are missing.
 *
 * Idempotent: a second run finds the rows it made and changes nothing.
 *
 * Usage:
 *   node scripts/seedStudioSamples.js           # dry run: prints the plan, writes nothing
 *   node scripts/seedStudioSamples.js --apply   # writes to the database in DATABASE_URL
 *
 * Refuses to run when NODE_ENV=production. With --apply it also refuses a
 * database that is not on this machine, unless SEED_ALLOW_REMOTE=1 is set.
 */
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const prisma = require("../src/lib/prisma");

const APPLY = process.argv.includes("--apply");

const SIZES = [
  { code: "s", label: "S" },
  { code: "m", label: "M" },
  { code: "l", label: "L" },
  { code: "xl", label: "XL" },
  { code: "xxl", label: "XXL" },
];

const CATEGORIES = [
  { slug: "hoodies", name: "Hoodies & Sweatshirts" },
  { slug: "caps", name: "Caps" },
];

// Front print zone for each product, in percent of the photo. The hoodie copies
// the T-shirt's calibrated front zone when it exists; the cap is set by eye.
const CAP_FRONT_ZONE = { cx: 50, cy: 50, width: 30, height: 24 };
// Back zone for the hoodie, in percent of the photo. Borrowed from the T-shirt's
// back-centre zone, so it is approximate until someone checks it in the Studio.
const HOODIE_BACK_ZONE = { cx: 50, cy: 46, width: 24, height: 17 };

const PRODUCTS = [
  {
    slug: "pullover-hoodie",
    productCode: "PL-HD-001",
    name: "Fleece Pullover Hoodie",
    categorySlug: "hoodies",
    description: "Brushed fleece pullover hoodie, 320 GSM, for teams, schools and corporate wear.",
    material: "Fleece",
    gsm: 320,
    moq: 10,
    priceMode: "TIERED",
    fixedPrice: null,
    variantType: "size",
    variants: SIZES,
    tiers: [
      { minQty: 10, maxQty: 99, unitPrice: 749 },
      { minQty: 100, maxQty: null, unitPrice: 699 },
    ],
    colours: ["navy"],
    assets: {
      navy: {
        front: "/images/products/hoodie/navy-front.png",
        back: "/images/products/hoodie/navy-back.png",
      },
    },
    frontZone: "tshirt",
    backZone: HOODIE_BACK_ZONE,
  },
  {
    slug: "baseball-cap",
    productCode: "PL-CP-001",
    name: "Structured Baseball Cap",
    categorySlug: "caps",
    description: "Six-panel structured cap in cotton twill, for events and promotions.",
    material: "Cotton twill",
    gsm: null,
    moq: 25,
    priceMode: "FIXED",
    fixedPrice: 189,
    variantType: null,
    variants: [],
    tiers: [],
    colours: ["navy", "white"],
    assets: {
      navy: { front: "/images/products/cap/navy-front.svg" },
      white: { front: "/images/products/cap/white-front.svg" },
    },
    frontZone: CAP_FRONT_ZONE,
    backZone: null,
  },
];

function plan(message) {
  console.log(`  ${message}`);
}

async function ensureCategory(spec) {
  const existing = await prisma.category.findUnique({ where: { slug: spec.slug }, select: { id: true } });
  if (existing) return existing.id;
  plan(`create category ${spec.slug} (${spec.name})`);
  if (!APPLY) return `(new:${spec.slug})`;
  const created = await prisma.category.create({ data: { slug: spec.slug, name: spec.name, active: true } });
  return created.id;
}

async function ensureProduct(spec, categoryId) {
  const existing = await prisma.product.findUnique({ where: { slug: spec.slug }, select: { id: true } });
  if (existing) return existing.id;
  plan(`create product ${spec.slug} (${spec.productCode})`);
  if (!APPLY) return `(new:${spec.slug})`;
  const created = await prisma.product.create({
    data: {
      slug: spec.slug,
      productCode: spec.productCode,
      name: spec.name,
      primaryCategoryId: categoryId,
      description: spec.description,
      material: spec.material,
      gsm: spec.gsm,
      moq: spec.moq,
      unit: "piece",
      priceMode: spec.priceMode,
      fixedPrice: spec.fixedPrice,
      customizable: true,
      variantType: spec.variantType,
      active: true,
    },
  });
  await prisma.productCategory.create({ data: { productId: created.id, categoryId, sortOrder: 0 } });
  return created.id;
}

async function ensureVariants(productId, spec) {
  for (const [index, variant] of spec.variants.entries()) {
    const existing = await prisma.productVariant.findUnique({
      where: { productId_code: { productId, code: variant.code } },
      select: { id: true },
    });
    if (existing) continue;
    plan(`${spec.slug}: add size ${variant.label}`);
    if (APPLY) {
      await prisma.productVariant.create({
        data: { productId, code: variant.code, label: variant.label, active: true, sortOrder: index },
      });
    }
  }
}

async function ensureTiers(productId, spec) {
  if (!spec.tiers.length) return;
  const count = await prisma.productPriceTier.count({ where: { productId } });
  if (count > 0) return;
  plan(`${spec.slug}: add ${spec.tiers.length} price tiers`);
  if (APPLY) {
    await prisma.productPriceTier.createMany({
      data: spec.tiers.map((tier, index) => ({ productId, ...tier, sortOrder: index })),
    });
  }
}

async function ensureColour(productId, colourSlug, index) {
  const colour = await prisma.color.findUnique({ where: { slug: colourSlug }, select: { id: true } });
  if (!colour) throw new Error(`Colour "${colourSlug}" not found in this database.`);
  const existing = await prisma.productColor.findUnique({
    where: { productId_colorId: { productId, colorId: colour.id } },
    select: { id: true },
  });
  if (existing) return colour.id;
  plan(`add colour ${colourSlug}`);
  if (APPLY) {
    await prisma.productColor.create({ data: { productId, colorId: colour.id, active: true, sortOrder: index } });
  }
  return colour.id;
}

async function ensureAsset(productId, colourId, type, url, alt) {
  const existing = await prisma.productAsset.findFirst({ where: { productId, colorId: colourId, type, url } });
  if (existing) {
    if (existing.active) return;
    plan(`re-activate ${type} ${url}`);
    if (APPLY) await prisma.productAsset.update({ where: { id: existing.id }, data: { active: true } });
    return;
  }
  plan(`add ${type} ${url}`);
  if (APPLY) {
    await prisma.productAsset.create({
      data: { productId, colorId: colourId, type, url, alt, sortOrder: 1, active: true, supportsArtworkOverlay: false },
    });
  }
}

async function ensureZone(productId, view, placementKey, geometry, label) {
  const existing = await prisma.placementZone.findFirst({
    where: { productId, view, placementKey, colorId: null },
  });
  if (existing) return;
  plan(`add ${view} zone ${placementKey}`);
  if (APPLY) {
    await prisma.placementZone.create({
      data: { productId, colorId: null, view, placementKey, label, active: true, ...geometry },
    });
  }
}

// Pocket and sleeve print areas. They sit on the front photo (the Studio reads
// them from the FRONT photo); the view and key must match the Studio's areas.
// Geometry is in percent of the photo, set by eye from the photo and not yet
// checked against a real print, so check each one in the Studio.
const PRINT_AREAS = {
  "cotton-round-neck": [
    { view: "POCKET", key: "pocket", label: "Chest Pocket", cx: 68, cy: 24, width: 12, height: 10 },
    { view: "RIGHT_SLEEVE", key: "right-sleeve", label: "Right Sleeve", cx: 15, cy: 30, width: 9, height: 12 },
    { view: "LEFT_SLEEVE", key: "left-sleeve", label: "Left Sleeve", cx: 85, cy: 30, width: 9, height: 12 },
  ],
  "pullover-hoodie": [
    { view: "POCKET", key: "pocket", label: "Kangaroo Pocket", cx: 50, cy: 66, width: 22, height: 12 },
    { view: "RIGHT_SLEEVE", key: "right-sleeve", label: "Right Sleeve", cx: 17, cy: 35, width: 10, height: 12 },
    { view: "LEFT_SLEEVE", key: "left-sleeve", label: "Left Sleeve", cx: 83, cy: 35, width: 10, height: 12 },
  ],
};

async function seedPrintAreas(slug) {
  const product = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
  if (!product) {
    plan(`${slug}: not in this database, print areas skipped`);
    return;
  }
  plan(`${slug}: pocket and sleeve print areas`);
  for (const area of PRINT_AREAS[slug]) {
    const { view, key, label, ...geometry } = area;
    await ensureZone(product.id, view, key, geometry, label);
  }
}

// The hoodie's front zone starts from the T-shirt's calibrated front zone.
async function frontZoneFor(spec) {
  if (spec.frontZone !== "tshirt") return spec.frontZone;
  const tshirt = await prisma.product.findUnique({ where: { slug: "cotton-round-neck" }, select: { id: true } });
  const zone = tshirt
    ? await prisma.placementZone.findFirst({
        where: { productId: tshirt.id, view: "FRONT", placementKey: "front-center", colorId: null },
      })
    : null;
  if (!zone) return { cx: 50, cy: 50, width: 24, height: 22 };
  return { cx: Number(zone.cx), cy: Number(zone.cy), width: Number(zone.width), height: Number(zone.height) };
}

async function seedProduct(spec, categoryId) {
  plan(`${spec.slug}:`);
  const productId = await ensureProduct(spec, categoryId);
  // A dry run has no product row yet, so the plan stops after the product line.
  if (!APPLY && productId.startsWith("(new:")) return;

  await ensureVariants(productId, spec);
  await ensureTiers(productId, spec);

  for (const [index, colourSlug] of spec.colours.entries()) {
    const colourId = await ensureColour(productId, colourSlug, index);
    const images = spec.assets[colourSlug];
    const alt = `${spec.name}, ${colourSlug}`;
    await ensureAsset(productId, colourId, "CUSTOMIZATION_FRONT", images.front, `${alt}, front`);
    await ensureAsset(productId, colourId, "GALLERY_FRONT", images.front, `${alt}, front`);
    if (images.back) {
      await ensureAsset(productId, colourId, "CUSTOMIZATION_BACK", images.back, `${alt}, back`);
      await ensureAsset(productId, colourId, "GALLERY_BACK", images.back, `${alt}, back`);
    }
  }

  await ensureZone(productId, "FRONT", "front-center", await frontZoneFor(spec), "Front centre");
  if (spec.backZone) await ensureZone(productId, "BACK", "back-center", spec.backZone, "Center Back");
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    console.error("[studio-samples] Refusing to run: NODE_ENV=production.");
    process.exitCode = 1;
    return;
  }
  let target = "(DATABASE_URL not set)";
  let host = "";
  try {
    const u = new URL(process.env.DATABASE_URL || "");
    host = u.hostname;
    target = `${u.hostname}:${u.port || "5432"}${u.pathname}`;
  } catch {
    // leave the fallback message
  }
  console.log(`[studio-samples] Target database: ${target}`);
  // Writing to a database that is not on this machine needs an explicit opt-in,
  // so a DATABASE_URL pointing at a shared or hosted database is not seeded by accident.
  const local = host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  if (APPLY && !local && process.env.SEED_ALLOW_REMOTE !== "1") {
    console.error(
      "[studio-samples] Refusing to write: the database is not on this machine. Set SEED_ALLOW_REMOTE=1 to allow it.",
    );
    process.exitCode = 1;
    return;
  }
  console.log(`[studio-samples] Mode: ${APPLY ? "APPLY — will write" : "DRY RUN — no writes (pass --apply to write)"}`);

  const categoryIds = {};
  for (const spec of CATEGORIES) categoryIds[spec.slug] = await ensureCategory(spec);
  for (const spec of PRODUCTS) await seedProduct(spec, categoryIds[spec.categorySlug]);
  for (const slug of Object.keys(PRINT_AREAS)) await seedPrintAreas(slug);

  console.log(APPLY ? "[studio-samples] Done." : "[studio-samples] Dry run complete. Nothing was written.");
}

main()
  .catch((err) => {
    console.error("[studio-samples] Failed:", err.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
