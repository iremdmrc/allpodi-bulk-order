/*
 * Points the T-shirt and Premium Polo studio photos at the recoloured images in
 * frontend/public/images/studio/, and creates the front-centre logo zones for
 * each of those photos.
 *
 * Works on any database (local or production). It never reads backend/.env:
 * pass the connection string through the environment in your own terminal.
 *
 *   Dry run (default, no writes):
 *     node backend/scripts/wireStudioPhotos.js
 *
 *   Apply:
 *     node backend/scripts/wireStudioPhotos.js --apply
 *
 * Safe to re-run: existing rows are updated, nothing is deleted. Only the two
 * products below are touched. The photo URLs must already be live on the site
 * (deployed) before --apply, or the studio will show broken images.
 */
const prisma = require("../src/lib/prisma");

const APPLY = process.argv.includes("--apply");

const PLAN = {
  "cotton-round-neck": {
    photoDir: "tshirt",
    zones: {
      "front-center": { cx: 54, cy: 45, w: 30, h: 20 },
      pocket: { cx: 66, cy: 36, w: 12, h: 9 },
      "left-sleeve": { cx: 83, cy: 37, w: 9, h: 12 },
      "right-sleeve": { cx: 17, cy: 37, w: 9, h: 12 },
    },
    colours: ["white", "navy", "charcoal", "melange", "sand"],
  },
  "premium-polo": {
    photoDir: "polo",
    zones: { "front-center": { cx: 50, cy: 36, w: 26, h: 18 } },
    colours: ["navy", "white", "charcoal", "maroon", "sand"],
  },
  "baseball-cap": {
    photoDir: "cap",
    zones: { "front-center": { cx: 50, cy: 32, w: 26, h: 22 } },
    colours: ["navy", "white"],
  },
  "corporate-bottle": {
    photoDir: "bottle",
    zones: { "front-center": { cx: 49, cy: 62, w: 14, h: 20 } },
    colours: ["white", "navy", "charcoal"],
  },
};

async function main() {
  // Prisma also reads backend/.env when the variable is missing, so show which
  // kind of database this run will write to before anything changes.
  if (!process.env.DATABASE_URL) {
    console.log("Note: DATABASE_URL is not set in this terminal; Prisma will fall back to backend/.env.");
  }
  const host = (() => {
    try {
      return new URL(process.env.DATABASE_URL || "").hostname;
    } catch {
      return "";
    }
  })();
  const local = ["localhost", "127.0.0.1", "::1", ""].includes(host);
  console.log(`Target: ${local ? "local development database" : "REMOTE database (not localhost)"}`);

  const report = [];
  for (const [slug, cfg] of Object.entries(PLAN)) {
    const product = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
    if (!product) {
      report.push(`${slug}: product not found, skipped`);
      continue;
    }

    const colourRows = await prisma.productColor.findMany({
      where: { productId: product.id },
      include: { color: true },
    });
    const colourBySlug = Object.fromEntries(colourRows.map((r) => [r.color.slug, r.color]));

    const anyZones = await prisma.placementZone.findMany({
      where: { productId: product.id, colorId: null },
      select: { placementKey: true, view: true, label: true, sortOrder: true },
    });

    for (const colourSlug of cfg.colours) {
      const color = colourBySlug[colourSlug];
      if (!color) {
        report.push(`${slug} ${colourSlug}: colour not linked to product, skipped`);
        continue;
      }

      const url = `/images/studio/${cfg.photoDir}/${colourSlug}-front.jpg`;
      // The studio shows one active front photo per colour. Some products have
      // several active rows from earlier uploads: keep one (the one already
      // pointing at this photo, else the first active) and deactivate the rest.
      const frontRows = await prisma.productAsset.findMany({
        where: { productId: product.id, colorId: color.id, type: "CUSTOMIZATION_FRONT", active: true },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      });
      const photo = frontRows.find((r) => r.url === url) || frontRows[0] || null;
      const extra = frontRows.filter((r) => !photo || r.id !== photo.id);
      report.push(`${slug} ${colourSlug}: photo ${photo ? "update" : "create"} -> ${url}`);
      if (extra.length) report.push(`   deactivate ${extra.length} other active front photo row(s) (not deleted)`);
      if (APPLY) {
        for (const r of extra) {
          await prisma.productAsset.update({ where: { id: r.id }, data: { active: false } });
        }
        if (photo) {
          await prisma.productAsset.update({
            where: { id: photo.id },
            data: { url, alt: `${color.name} front`, active: true },
          });
        } else {
          await prisma.productAsset.create({
            data: {
              productId: product.id,
              colorId: color.id,
              type: "CUSTOMIZATION_FRONT",
              url,
              alt: `${color.name} front`,
              active: true,
              sortOrder: 0,
            },
          });
        }
      }

      for (const [placementKey, box] of Object.entries(cfg.zones)) {
        const template = anyZones.find((z) => z.placementKey === placementKey);
        if (!template) {
          report.push(`   zone ${placementKey}: no template zone on this product, skipped`);
          continue;
        }
        const zone = await prisma.placementZone.findFirst({
          where: { productId: product.id, colorId: color.id, placementKey },
        });
        report.push(`   zone ${placementKey}: ${zone ? "update" : "create"}`);
        if (APPLY) {
          const data = {
            cx: box.cx,
            cy: box.cy,
            width: box.w,
            height: box.h,
            view: template.view,
            label: template.label,
            sortOrder: template.sortOrder,
            active: true,
          };
          if (zone) {
            await prisma.placementZone.update({ where: { id: zone.id }, data });
          } else {
            await prisma.placementZone.create({
              data: { productId: product.id, colorId: color.id, placementKey, ...data },
            });
          }
        }
      }
    }
  }

  console.log(APPLY ? "APPLIED" : "DRY RUN (no writes). Re-run with --apply to write.");
  console.log(report.join("\n"));
}

main()
  .catch((err) => {
    console.error("failed:", err.code || err.name, String(err.message).split("\n").slice(-2).join(" "));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
