// Read-only report: which deal pages search engines may index under the previous 30-day policy
// (PR #53) and under the current quality-based policy, on the database in DATABASE_URL.
//
//   bun --no-env-file run src/seo-index-report.ts            # markdown table
//   bun --no-env-file run src/seo-index-report.ts --json     # machine-readable
//
// It only reads: deals, merchant-image checks and price-history aggregates. It writes nothing to
// the database or the cache.
import prisma from "./lib/prisma";
import { normalizeWatchedProductUrl } from "./lib/price-alert-watch";
import { getMerchantImageOverride } from "./services/merchant-images/presentation";
import {
  buildDealIndexSnapshot,
  dealIndexSelect,
  duplicateKey,
  type IndexableDealRow,
} from "./services/deal-indexing";
import { dealDisplayTitle, hasMeaningfulTitle, type DealIndexReason } from "@savekaro/content/deal-seo";

const DAY_MS = 86_400_000;
const BATCH = 2_000;

// The PR #53 policy, kept verbatim as the baseline.
type LegacyReason = "indexable" | "inactive" | "expired" | "stale" | "no-merchant" | "thin-title" | "removed";
function legacyIndexability(row: IndexableDealRow, now: number): LegacyReason {
  const deal = { ...row, ...getMerchantImageOverride(row, row.merchantImage) };
  if (deal.status === "FAKE") return "removed";
  if (deal.isActive === false || deal.status !== "ACTIVE") return "inactive";
  if (deal.expiresAt && deal.expiresAt.getTime() <= now) return "expired";
  if (now - deal.createdAt.getTime() > 30 * DAY_MS) return "stale";
  let reddit = true;
  try {
    reddit = /(^|\.)(reddit\.com|redd\.it|redditmedia\.com)$/.test(new URL(deal.productUrl).hostname.toLowerCase());
  } catch { /* An unparsable link was treated as no merchant. */ }
  if (!deal.store?.trim() || reddit) return "no-merchant";
  if (!hasMeaningfulTitle(dealDisplayTitle(deal))) return "thin-title";
  return "indexable";
}

async function* allDeals() {
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.deal.findMany({
      orderBy: { id: "asc" },
      take: BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: dealIndexSelect,
    });
    yield* rows;
    if (rows.length < BATCH) return;
    cursor = rows[rows.length - 1].id;
  }
}

/** The PR #53 sitemap: the newest 5,000 recent deals, filtered and deduplicated in memory. */
async function legacySitemap(now: number) {
  const started = performance.now();
  const rows = await prisma.deal.findMany({
    where: {
      isActive: true,
      status: "ACTIVE",
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date(now) } }],
      store: { not: null },
      createdAt: { gte: new Date(now - 30 * DAY_MS) },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 5_000,
    select: dealIndexSelect,
  });
  const seen = new Set<string>();
  for (const row of rows) {
    if (legacyIndexability(row, now) !== "indexable") continue;
    const key = `${row.region}:${normalizeWatchedProductUrl(row.productUrl) ?? row.productUrl}`;
    seen.add(key);
  }
  return { urls: seen.size, ms: performance.now() - started };
}

async function main() {
  const now = Date.now();
  const legacy: Partial<Record<LegacyReason, number>> = {};
  const created = new Map<string, number>();
  let legacyDuplicatePages = 0;
  const legacyKeys = new Set<string>();
  for await (const row of allDeals()) {
    const reason = legacyIndexability(row, now);
    legacy[reason] = (legacy[reason] ?? 0) + 1;
    created.set(row.id, row.createdAt.getTime());
    if (reason === "indexable") {
      const key = duplicateKey(row) ?? row.id;
      if (legacyKeys.has(key)) legacyDuplicatePages += 1;
      legacyKeys.add(key);
    }
  }
  const before = await legacySitemap(now);

  const started = performance.now();
  const snapshot = await buildDealIndexSnapshot(now);
  const afterMs = performance.now() - started;
  const reasons = snapshot.reasons;
  const r = (reason: DealIndexReason) => reasons[reason] ?? 0;
  const indexedOld = snapshot.entries.filter((entry) => now - (created.get(entry.id) ?? now) > 30 * DAY_MS).length;
  const evaluated = [...created.keys()].length;

  const rows: [string, number | string, number | string][] = [
    ["Total deals evaluated", evaluated, snapshot.evaluated],
    ["Indexable deal pages", legacy.indexable ?? 0, snapshot.entries.length],
    ["Indexable deals older than 30 days", 0, indexedOld],
    ["Excluded expired or inactive deals", (legacy.expired ?? 0) + (legacy.inactive ?? 0), r("expired") + r("inactive")],
    ["Excluded low-quality deals (no store, Reddit-only, thin title)", (legacy["no-merchant"] ?? 0) + (legacy["thin-title"] ?? 0), r("no-merchant") + r("thin-title")],
    ["Excluded old deals with no evidence (unverified, store said gone)", legacy.stale ?? 0, r("unverified") + r("listing-unavailable")],
    ["Excluded duplicate deal pages", 0, r("duplicate")],
    ["Sitemap URL count", before.urls, snapshot.entries.length],
    ["Sitemap generation time", `${Math.round(before.ms)} ms`, `${Math.round(afterMs)} ms`],
  ];

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ measuredAt: new Date(now).toISOString(), before: { reasons: legacy, sitemap: before, duplicatePagesIndexable: legacyDuplicatePages }, after: { reasons, sitemapUrls: snapshot.entries.length, indexedOlderThan30Days: indexedOld, buildMs: afterMs }, rows }, null, 2));
  } else {
    console.log("| Metric | Before (30-day window) | After (quality-based) |\n|---|---:|---:|");
    for (const [metric, left, right] of rows) console.log(`| ${metric} | ${left} | ${right} |`);
    console.log("\nAfter, by reason:");
    for (const [reason, value] of Object.entries(reasons).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))) console.log(`- ${reason}: ${value}`);
    console.log(`\nBefore, indexable pages that were duplicates of another indexable page: ${legacyDuplicatePages}`);
    console.log(`Measured ${new Date(now).toISOString()}.`);
  }
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
