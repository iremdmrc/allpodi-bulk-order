/*
 * Copies the product catalogue from the LOCAL development database into a
 * TARGET database (for example production), keeping the same row ids so the
 * relations stay intact.
 *
 * Source: backend/.env (must point at localhost). Never read from production.
 * Target: the TARGET_DATABASE_URL environment variable, set in your own terminal.
 *
 *   Dry run (default, prints row counts, no writes):
 *     node backend/scripts/importCatalogToTarget.js
 *
 *   Apply (writes to the target only; existing rows with the same id or slug
 *   are skipped, nothing is deleted or updated):
 *     node backend/scripts/importCatalogToTarget.js --apply
 *
 * Customer, quote, lead, artwork and staff tables are NOT copied.
 */
const path = require("node:path");

const backendDir = path.join(__dirname, "..");
// Force the local .env to win over any DATABASE_URL already set in this shell.
require("dotenv").config({ path: path.join(backendDir, ".env"), override: true });

const { PrismaClient } = require("@prisma/client");

const APPLY = process.argv.includes("--apply");
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "::1", ""];

// Parent tables first, so foreign keys are satisfied.
const TABLES = [
  "category",
  "tag",
  "color",
  "product",
  "productCategory",
  "productPriceTier",
  "productColor",
  "productVariant",
  "productSpecification",
  "productAsset",
  "placementZone",
  "productRelated",
  "productTag",
  "solution",
  "solutionProduct",
  "productAttributeConfig",
  "productAttribute",
];

function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

async function main() {
  const sourceUrl = process.env.DATABASE_URL || "";
  if (!LOCAL_HOSTS.includes(hostOf(sourceUrl))) {
    throw new Error("Source is not the local development database. Refusing to run.");
  }

  // Source client: reads the local database through src/lib/prisma.
  const source = require(path.join(backendDir, "src/lib/prisma"));

  const targetUrl = process.env.TARGET_DATABASE_URL || "";
  let target = null;
  if (targetUrl) {
    if (LOCAL_HOSTS.includes(hostOf(targetUrl))) {
      throw new Error("TARGET_DATABASE_URL points at localhost. Use the remote database address.");
    }
    target = new PrismaClient({ datasources: { db: { url: targetUrl } } });
    console.log("Target: remote database (address not printed)");
  } else {
    console.log("No TARGET_DATABASE_URL set: showing source counts only.");
  }

  console.log(APPLY ? "MODE: APPLY" : "MODE: DRY RUN (no writes)");

  for (const model of TABLES) {
    const rows = await source[model].findMany();
    console.log(`${model}: ${rows.length} row(s)`);
    if (APPLY && target) {
      if (rows.length === 0) continue;
      const result = await target[model].createMany({ data: rows, skipDuplicates: true });
      console.log(`   written to target: ${result.count} (existing rows skipped)`);
    }
  }

  if (target) await target.$disconnect();
  await source.$disconnect();
}

main().catch((err) => {
  console.error("failed:", err.code || err.name, String(err.message).split("\n").slice(-2).join(" "));
  process.exitCode = 1;
});
