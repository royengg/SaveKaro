import prisma from "../lib/prisma";
import { cacheGet, cacheSet } from "../lib/cache";
import logger from "../lib/logger";
import { normalizeWatchedProductUrl } from "../lib/price-alert-watch";
import { getMerchantImageOverride, merchantImageSelect } from "./merchant-images/presentation";
import {
  dealIndexability,
  isIndexedReason,
  type DealIndexReason,
  type DealIndexSignals,
  type DealSeoInput,
} from "@savekaro/content/deal-seo";

// Loads the evidence behind a deal's indexing decision. The deal document, the deal sitemap and
// the deal API all decide through this module, so a page and its sitemap entry always agree.

/** The merchant-image record, with the outcome of its last merchant-page check. */
export const merchantCheckSelect = { ...merchantImageSelect, outcome: true } as const;

/** Fields the indexing decision reads from a deal row. */
export const dealIndexSelect = {
  id: true,
  title: true,
  cleanTitle: true,
  store: true,
  productUrl: true,
  imageUrl: true,
  region: true,
  status: true,
  isActive: true,
  expiresAt: true,
  createdAt: true,
  titleProcessedAt: true,
  merchantImage: { select: merchantCheckSelect },
} as const;

export interface MerchantCheck {
  productUrl: string | null;
  originalTitle: string | null;
  originalImage: string | null;
  imageUrl: string | null;
  listingTitle: string | null;
  validUntil: Date | null;
  outcome: string | null;
}

export interface IndexableDealRow {
  id: string;
  title: string;
  cleanTitle: string | null;
  store: string | null;
  productUrl: string;
  imageUrl: string | null;
  region: string;
  status: string;
  isActive: boolean;
  expiresAt: Date | null;
  createdAt: Date;
  titleProcessedAt: Date | null;
  merchantImage: MerchantCheck | null;
}

export interface PriceHistorySummary {
  points: number;
  /** A lower bound: 2 when the lowest and highest recorded prices differ. */
  distinctPrices: number;
  lastRecordedAt: Date | null;
}

export interface DealIndexDecision {
  reason: DealIndexReason;
  indexable: boolean;
  /** When shoppers last saw the page change: publication, a cleaned title or a new price. */
  lastModified: Date;
}

const NO_PRICE_HISTORY: PriceHistorySummary = { points: 0, distinctPrices: 0, lastRecordedAt: null };

// Outcomes of the merchant-image worker (services/merchant-images). The store showed the product
// listing: with a usable photo, with the deal's own photo, or without any usable photo.
const LISTING_SHOWN = new Set(["image-discovered", "current-image-verified", "captured", "gallery-image-unavailable"]);
// The store answered without that product: a missing page or a redirect to something else.
const LISTING_NOT_SHOWN = new Set(["listing-unavailable", "invalid-product-page", "product-page-unavailable"]);
// Everything else (bot checks, rate limits, timeouts, server errors, pending backfills, unsupported
// stores) says nothing about the product and counts neither way.

/**
 * The last conclusive merchant check for the deal's current link. The worker keeps the listing
 * title from its last successful check through later bot checks and retries, and records which
 * link it checked, so a result for an older link is ignored.
 */
export function merchantListingSignal(
  deal: { productUrl: string },
  check: Pick<MerchantCheck, "productUrl" | "listingTitle" | "outcome"> | null | undefined,
): NonNullable<DealIndexSignals["listing"]> {
  if (!check || check.productUrl !== deal.productUrl) return "unknown";
  if (check.listingTitle || (check.outcome && LISTING_SHOWN.has(check.outcome))) return "verified";
  if (check.outcome && LISTING_NOT_SHOWN.has(check.outcome)) return "unavailable";
  return "unknown";
}

/** The deal as shoppers see it: the verified listing name replaces a pasted title. */
export function seoDealInput(row: IndexableDealRow): DealSeoInput {
  return { ...row, ...getMerchantImageOverride(row, row.merchantImage) };
}

function summarize(points: number, lowest: unknown, highest: unknown, lastRecordedAt: Date | null): PriceHistorySummary {
  if (!points) return NO_PRICE_HISTORY;
  const different = lowest != null && highest != null && String(lowest) !== String(highest);
  return { points, distinctPrices: different ? 2 : 1, lastRecordedAt };
}

/** One aggregate over the deal's (dealId, createdAt) index; no history rows are loaded. */
export async function loadPriceHistorySummary(dealId: string): Promise<PriceHistorySummary> {
  const result = await prisma.priceHistory.aggregate({
    where: { dealId },
    _count: { _all: true },
    _min: { price: true },
    _max: { price: true, createdAt: true },
  });
  return summarize(result._count._all, result._min.price, result._max.price, result._max.createdAt);
}

/**
 * Price history summaries for every deal with more than one recorded price, in one grouped
 * query. Deals with a single price (recorded when they were posted) never change a decision.
 */
export async function loadPriceHistorySummaries(): Promise<Map<string, PriceHistorySummary>> {
  const groups = await prisma.priceHistory.groupBy({
    by: ["dealId"],
    _count: { _all: true },
    _min: { price: true },
    _max: { price: true, createdAt: true },
    having: { dealId: { _count: { gt: 1 } } },
  });
  return new Map(groups.map((group) => [
    group.dealId,
    summarize(group._count._all, group._min.price, group._max.price, group._max.createdAt),
  ]));
}

export function lastModified(row: Pick<IndexableDealRow, "createdAt" | "titleProcessedAt">, history: PriceHistorySummary) {
  const times = [row.createdAt, row.titleProcessedAt, history.lastRecordedAt]
    .filter((time): time is Date => time instanceof Date)
    .map((time) => time.getTime());
  return new Date(Math.max(...times));
}

/** The shared decision for a deal row and its loaded price history. */
export function decideFromSignals(
  row: IndexableDealRow,
  history: PriceHistorySummary = NO_PRICE_HISTORY,
  now = Date.now(),
): DealIndexDecision {
  const signals: DealIndexSignals = {
    listing: merchantListingSignal(row, row.merchantImage),
    priceHistory: history,
  };
  const reason = dealIndexability(seoDealInput(row), signals, now);
  return { reason, indexable: isIndexedReason(reason), lastModified: lastModified(row, history) };
}

/** How long a deal page waits for a first snapshot before deciding without duplicate data. */
const PAGE_SNAPSHOT_WAIT_MS = 1_500;
const LISTING_SNAPSHOT_WAIT_MS = 8_000;

/**
 * The decision for one deal page, as its document and the deal API state it. An indexable deal
 * that is not its product's chosen page in the site-wide snapshot is a duplicate. A deal newer than
 * the snapshot is a duplicate when another deal already represents its product, until the next
 * snapshot reconsiders the group.
 */
export async function decideDealIndexing(row: IndexableDealRow, now = Date.now()): Promise<DealIndexDecision> {
  const history = await loadPriceHistorySummary(row.id);
  const decision = decideFromSignals(row, history, now);
  if (!decision.indexable) return decision;
  const key = duplicateKey(row);
  const snapshot = key ? await getPageSnapshot() : null;
  const primary = key && snapshot?.primaries[key];
  return primary && primary !== row.id ? { ...decision, reason: "duplicate", indexable: false } : decision;
}

// ---------------------------------------------------------------------------------------------
// The site-wide index: every deal decided once, with one page chosen per product.

export interface DealIndexEntry {
  id: string;
  lastmod: string;
  // What the listing pages (services/deal-listings.ts) group and order by.
  region: string;
  categoryId: string;
  storeKey: string | null;
  postedAt: number;
  /** An offer shoppers can still use, rather than one kept for its price history. */
  current: boolean;
}

export interface DealIndexSnapshot {
  builtAt: number;
  /** Deals evaluated, including removed and storeless ones. */
  evaluated: number;
  /** Indexable deal pages, one per product and region, most recently changed first. */
  entries: DealIndexEntry[];
  /** For each product and region with an indexable deal, the deal page that represents it. */
  primaries: Record<string, string>;
  /** The name most deals use for each store key among the entries. */
  storeNames: Record<string, string>;
  /** How many deals each reason covers. Duplicates are counted only as "duplicate". */
  reasons: Partial<Record<DealIndexReason, number>>;
}

/**
 * The sitemap and the listing pages rebuild a snapshot older than this. A full build reads every
 * deal, so builds happen only when one of them is requested and the last one is this old, at most 8
 * times a day.
 */
export const SITEMAP_SNAPSHOT_MAX_AGE_MS = 3 * 60 * 60 * 1000;
// Deal pages use a snapshot up to a day old for duplicates, and never wait for a rebuild unless
// there is none at all.
const PAGE_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
// Deals are judged as they will be when the sitemap's snapshot is replaced (plus its HTTP cache),
// so a deal that expires or ages out before then is already off the sitemap.
const DEAL_INDEX_HORIZON_MS = SITEMAP_SNAPSHOT_MAX_AGE_MS + 60 * 60 * 1000;
const DEAL_INDEX_CACHE_KEY = "seo:deal-index:v2";
const DEAL_INDEX_CACHE_SECONDS = 2 * 24 * 60 * 60;
// How often a process checks the shared cache for a snapshot another process built.
const DEAL_INDEX_RECHECK_MS = 5 * 60 * 1000;
const DEAL_INDEX_BATCH = 2_000;
/** One sitemap file holds at most 50,000 URLs. */
export const DEAL_SITEMAP_LIMIT = 50_000;

/** Deals for the same product in the same region compete for one search result. */
export function duplicateKey(deal: { region: string; productUrl: string }): string | null {
  const normalized = normalizeWatchedProductUrl(deal.productUrl);
  return normalized ? `${deal.region}:${normalized}` : null;
}

interface Candidate {
  id: string;
  key: string | null;
  reason: DealIndexReason;
  lastModified: number;
  current: boolean;
  createdAt: number;
  region: string;
  categoryId: string;
  storeKey: string | null;
  store: string;
}

/** The stores' own spelling, or the most common one. */
function nameStores(entries: Candidate[]): Record<string, string> {
  const spellings = new Map<string, Map<string, number>>();
  for (const { storeKey, store } of entries) {
    if (!storeKey) continue;
    const counts = spellings.get(storeKey) ?? new Map<string, number>();
    counts.set(store, (counts.get(store) ?? 0) + 1);
    spellings.set(storeKey, counts);
  }
  return Object.fromEntries([...spellings].map(([key, counts]) => [
    key,
    [...counts].sort((left, right) => right[1] - left[1] || (left[0] < right[0] ? -1 : 1))[0][0],
  ]));
}

/**
 * The page that represents a product: a current offer before a finished one, then the newest,
 * whose price is the latest a shopper can act on.
 */
export function comparePrimary(left: Candidate, right: Candidate): number {
  return Number(right.current) - Number(left.current) ||
    right.createdAt - left.createdAt ||
    (left.id < right.id ? 1 : left.id > right.id ? -1 : 0);
}

export async function buildDealIndexSnapshot(now = Date.now()): Promise<DealIndexSnapshot> {
  const judgedAt = now + DEAL_INDEX_HORIZON_MS;
  const [history, removed, storeless] = await Promise.all([
    loadPriceHistorySummaries(),
    prisma.deal.count({ where: { status: "FAKE" } }),
    prisma.deal.count({ where: { status: { not: "FAKE" }, store: null } }),
  ]);
  const reasons: Partial<Record<DealIndexReason, number>> = {};
  const count = (reason: DealIndexReason, by = 1) => { reasons[reason] = (reasons[reason] ?? 0) + by; };
  if (removed) count("removed", removed);
  if (storeless) count("no-merchant", storeless);
  let evaluated = removed + storeless;

  const candidates: Candidate[] = [];
  let cursor: string | undefined;
  for (;;) {
    const rows = await prisma.deal.findMany({
      where: { status: { not: "FAKE" }, store: { not: null } },
      orderBy: { id: "asc" },
      take: DEAL_INDEX_BATCH,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: { ...dealIndexSelect, categoryId: true, storeKey: true },
    });
    for (const row of rows) {
      const decision = decideFromSignals(row, history.get(row.id), judgedAt);
      count(decision.reason);
      if (!decision.indexable) continue;
      candidates.push({
        id: row.id,
        key: duplicateKey(row),
        reason: decision.reason,
        lastModified: decision.lastModified.getTime(),
        current: row.isActive && row.status === "ACTIVE" && !(row.expiresAt && row.expiresAt.getTime() <= judgedAt),
        createdAt: row.createdAt.getTime(),
        region: row.region,
        categoryId: row.categoryId,
        storeKey: row.storeKey,
        store: row.store?.trim() ?? "",
      });
    }
    evaluated += rows.length;
    if (rows.length < DEAL_INDEX_BATCH) break;
    cursor = rows[rows.length - 1].id;
  }

  const primaries: Record<string, string> = {};
  const entries: Candidate[] = [];
  for (const candidate of [...candidates].sort(comparePrimary)) {
    if (candidate.key && primaries[candidate.key]) {
      count(candidate.reason, -1);
      count("duplicate");
      continue;
    }
    if (candidate.key) primaries[candidate.key] = candidate.id;
    entries.push(candidate);
  }
  entries.sort((left, right) => right.lastModified - left.lastModified || (left.id < right.id ? -1 : 1));
  if (entries.length > DEAL_SITEMAP_LIMIT) {
    logger.warn({ indexable: entries.length }, "More indexable deals than one sitemap file holds; listing the most recently changed");
  }

  const listed = entries.slice(0, DEAL_SITEMAP_LIMIT);

  return {
    builtAt: now,
    evaluated,
    entries: listed.map((entry) => ({
      id: entry.id,
      lastmod: new Date(entry.lastModified).toISOString(),
      region: entry.region,
      categoryId: entry.categoryId,
      storeKey: entry.storeKey,
      postedAt: entry.createdAt,
      current: entry.current,
    })),
    primaries,
    storeNames: nameStores(listed),
    reasons,
  };
}

let memo: { snapshot: DealIndexSnapshot; recheckAfter: number } | null = null;
let rebuilding: Promise<DealIndexSnapshot> | null = null;

function remember(snapshot: DealIndexSnapshot) {
  if (!memo || snapshot.builtAt >= memo.snapshot.builtAt) {
    memo = { snapshot, recheckAfter: Date.now() + DEAL_INDEX_RECHECK_MS };
  }
  return memo.snapshot;
}

function rebuildSnapshot(): Promise<DealIndexSnapshot> {
  rebuilding ??= (async () => {
    const started = Date.now();
    const snapshot = await buildDealIndexSnapshot(started);
    logger.info({
      evaluated: snapshot.evaluated,
      indexable: snapshot.entries.length,
      reasons: snapshot.reasons,
      ms: Date.now() - started,
    }, "Built the deal search index");
    await cacheSet(DEAL_INDEX_CACHE_KEY, snapshot, DEAL_INDEX_CACHE_SECONDS);
    return remember(snapshot);
  })().finally(() => {
    rebuilding = null;
  });
  return rebuilding;
}

interface SnapshotOptions {
  /** Rebuild a snapshot older than this. */
  maxAgeMs: number;
  /** Return an older snapshot at once while a new one builds. */
  serveStale: boolean;
  /** Without any snapshot, wait at most this long for one, then return null. */
  waitMs?: number;
}

/** The newest snapshot any process has built, or null. Never builds one. */
export async function peekDealIndexSnapshot(now = Date.now()): Promise<DealIndexSnapshot | null> {
  if (!memo || memo.recheckAfter <= now) {
    const shared = await cacheGet<DealIndexSnapshot>(DEAL_INDEX_CACHE_KEY).catch(() => null);
    if (shared) remember(shared);
    else if (memo) memo.recheckAfter = now + DEAL_INDEX_RECHECK_MS;
  }
  return memo?.snapshot ?? null;
}

async function snapshotFor({ maxAgeMs, serveStale, waitMs }: SnapshotOptions): Promise<DealIndexSnapshot | null> {
  const now = Date.now();
  const current = await peekDealIndexSnapshot(now);
  if (current && now - current.builtAt <= maxAgeMs) return current;

  const building = rebuildSnapshot();
  if (current && serveStale) {
    building.catch((error) => logger.warn({ error }, "Could not rebuild the deal search index"));
    return current;
  }
  if (waitMs === undefined) return building;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      building,
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitMs); }),
    ]);
  } catch (error) {
    logger.warn({ error }, "Could not load the deal search index");
    return current;
  } finally {
    clearTimeout(timer);
  }
}

/** The snapshot the sitemap lists: never older than SITEMAP_SNAPSHOT_MAX_AGE_MS. */
export function getSitemapSnapshot(): Promise<DealIndexSnapshot | null> {
  return snapshotFor({ maxAgeMs: SITEMAP_SNAPSHOT_MAX_AGE_MS, serveStale: false });
}

/**
 * The snapshot the listing pages show: the sitemap's own. Visitors get the last one while a new one
 * builds, and only wait when there is none at all.
 */
export function getListingSnapshot(): Promise<DealIndexSnapshot | null> {
  return snapshotFor({ maxAgeMs: SITEMAP_SNAPSHOT_MAX_AGE_MS, serveStale: true, waitMs: LISTING_SNAPSHOT_WAIT_MS });
}

/** The snapshot deal pages check for duplicates. Pages never wait long for it. */
function getPageSnapshot(): Promise<DealIndexSnapshot | null> {
  return snapshotFor({ maxAgeMs: PAGE_SNAPSHOT_MAX_AGE_MS, serveStale: true, waitMs: PAGE_SNAPSHOT_WAIT_MS });
}

/** For tests: forget the parsed snapshot so the next read loads or builds a new one. */
export function forgetDealIndexSnapshot() {
  memo = null;
}
