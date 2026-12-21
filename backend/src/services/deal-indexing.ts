import prisma from "../lib/prisma";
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

/** The decision for one deal page, as its document and the deal API state it. */
export async function decideDealIndexing(row: IndexableDealRow, now = Date.now()): Promise<DealIndexDecision> {
  const history = await loadPriceHistorySummary(row.id);
  return decideFromSignals(row, history, now);
}
