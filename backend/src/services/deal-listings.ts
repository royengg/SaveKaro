import prisma from "../lib/prisma";
import { cacheGetOrSet } from "../lib/cache";
import { CACHE_TTL } from "../config/constants";
import { getCanonicalStoreKey, getStorePageKey } from "../lib/store-key";
import { loadCategoryList } from "../routes/categories";
import {
  getListingSnapshot,
  peekDealIndexSnapshot,
  type DealIndexSnapshot,
} from "./deal-indexing";
import { getDealListSelect, serializeDealsForClient } from "./deal-query";
import {
  categoryHref,
  isFeedListing,
  listingPath,
  parseListingPath,
  type DealListing,
  type ListingRegion,
  type ListingScope,
} from "@savekaro/content/deal-listings";

// The listing pages show exactly the deals in the deal sitemap, from the same snapshot. Pages are
// cut in memory, so a page view reads one page of deals by ID and never counts or scans the table,
// and every deal the sitemap lists is reachable through /deals.

export const LISTING_PAGE_SIZE = 30;
/** A category, store or region with fewer current deals is noindex, unlisted and mostly unlinked. */
export const MIN_LISTING_DEALS = 8;

const REGIONS: ListingRegion[] = ["INDIA", "CANADA", "WORLD"];
/** Myntra deals in India already have their own page. */
const MYNTRA_PATH = "/myntra-deals";
// Link shorteners and social sites that a deal's link can name instead of its store.
const NOT_STORES = new Set([
  "bitly", "bitli", "bittli", "tinyurl", "rb", "rbgy", "cuttly", "fkrt", "shorturl", "t", "tme",
  "telegram", "whatsapp", "wa", "youtube", "youtu", "instagram", "facebook", "twitter", "x",
  "reddit", "redd", "discord", "google", "imgur", "linktr", "other", "unknown", "store", "online",
]);

interface ScopeDeals {
  current: string[];
  ended: string[];
  newest: number;
}
type ScopeIndex = Map<string, ScopeDeals>;

const scopeKey = (region: string, kind: ListingScope["kind"], id = "") => `${region}:${kind}:${id}`;
const indexes = new WeakMap<DealIndexSnapshot, ScopeIndex>();

/** Deal IDs per listing, newest first. Computed once for each snapshot. */
function scopeIndex(snapshot: DealIndexSnapshot): ScopeIndex {
  const known = indexes.get(snapshot);
  if (known) return known;
  const index: ScopeIndex = new Map();
  const add = (key: string, id: string, current: boolean, postedAt: number) => {
    const scope = index.get(key) ?? { current: [], ended: [], newest: 0 };
    (current ? scope.current : scope.ended).push(id);
    if (current) scope.newest = Math.max(scope.newest, postedAt);
    index.set(key, scope);
  };
  const newestFirst = [...snapshot.entries].sort((left, right) =>
    right.postedAt - left.postedAt || (left.id < right.id ? 1 : -1));
  for (const { id, region, categoryId, storeKey, current, postedAt } of newestFirst) {
    add(scopeKey(region, "all"), id, current, postedAt);
    if (!current) continue;
    add(scopeKey(region, "category", categoryId), id, current, postedAt);
    if (storeKey && !NOT_STORES.has(storeKey)) add(scopeKey(region, "store", storeKey), id, current, postedAt);
  }
  indexes.set(snapshot, index);
  return index;
}

const EMPTY: ScopeDeals = { current: [], ended: [], newest: 0 };
/** "Other" collects unsorted deals, so its page has no topic to rank for. */
const UNSORTED_CATEGORY = "other";
const hasEnoughDeals = (scope: ScopeDeals | undefined) => (scope?.current.length ?? 0) >= MIN_LISTING_DEALS;

async function loadPageDeals(snapshot: DealIndexSnapshot, path: string, currentIds: string[], endedIds: string[]) {
  const load = async () => {
    const rows = await prisma.deal.findMany({
      where: {
        OR: [
          { id: { in: currentIds }, isActive: true, status: "ACTIVE" },
          { id: { in: endedIds }, status: { not: "FAKE" } },
        ],
      },
      select: getDealListSelect(false),
    });
    const byId = new Map(serializeDealsForClient(rows).map((deal) => [deal.id as string, deal]));
    const pick = (ids: string[]) => ids.flatMap((id) => byId.get(id) ?? []);
    return { deals: pick(currentIds), endedDeals: pick(endedIds) };
  };
  return cacheGetOrSet(`deals:listing:${snapshot.builtAt}:${path}`, CACHE_TTL.DEALS_LIST, load);
}

export type ListedDeal = Awaited<ReturnType<typeof loadPageDeals>>["deals"][number];

export type ListingResult =
  | { status: "ok"; listing: DealListing<ListedDeal> }
  | { status: "moved"; path: string }
  | { status: "missing" };

const MISSING: ListingResult = { status: "missing" };

/** Resolves a listing address. Rejects when the snapshot or database is unavailable. */
export async function loadDealListing(requestedPath: string): Promise<ListingResult> {
  // Store aliases, capitals and a trailing slash all lead to one address.
  const tidy = requestedPath.toLowerCase().replace(/(.)\/+$/, "$1");
  const parsed = parseListingPath(tidy);
  if (!parsed) return MISSING;
  const { page } = parsed;
  const scope = { ...parsed.scope };

  let id = "";
  let label = "";
  if (scope.kind === "category") {
    const category = (await loadCategoryList()).data.find(({ slug }) => slug === scope.slug);
    if (!category) return MISSING;
    id = category.id;
    label = category.name;
  } else if (scope.kind === "store") {
    const key = getStorePageKey(scope.slug ?? "");
    if (!key || NOT_STORES.has(key)) return MISSING;
    if (key === "myntra" && scope.region === "INDIA") return { status: "moved", path: MYNTRA_PATH };
    scope.slug = key;
    id = key;
  }

  const snapshot = await getListingSnapshot();
  if (!snapshot) throw new Error("The deal search index is unavailable");
  const index = scopeIndex(snapshot);
  const deals = index.get(scopeKey(scope.region, scope.kind, id)) ?? EMPTY;
  if (scope.kind === "store") {
    if (deals.current.length === 0) return MISSING;
    label = snapshot.storeNames[id] || id;
  }

  const total = deals.current.length + deals.ended.length;
  const pages = Math.max(1, Math.ceil(total / LISTING_PAGE_SIZE));
  if (page > pages) return MISSING;
  const path = listingPath(scope, page);
  if (path !== requestedPath) return { status: "moved", path };

  const start = (page - 1) * LISTING_PAGE_SIZE;
  const currentIds = deals.current.slice(start, start + LISTING_PAGE_SIZE);
  const endedStart = Math.max(0, start - deals.current.length);
  const endedIds = deals.ended.slice(endedStart, endedStart + LISTING_PAGE_SIZE - currentIds.length);
  return {
    status: "ok",
    listing: {
      ...scope,
      path,
      label,
      page,
      pages,
      indexable: hasEnoughDeals(deals) && !(scope.kind === "category" && scope.slug === UNSORTED_CATEGORY),
      regions: scope.kind === "all"
        ? REGIONS.filter((region) => region === "INDIA" || index.has(scopeKey(region, "all")))
        : [],
      ...(isFeedListing(scope, page)
        ? { deals: [], endedDeals: [] }
        : await loadPageDeals(snapshot, path, currentIds, endedIds)),
    },
  };
}

/** First pages worth a search visit, for the sitemap. Later pages are reached from these. */
export async function listIndexableListings(snapshot: DealIndexSnapshot): Promise<Array<{ path: string; lastmod: string }>> {
  const index = scopeIndex(snapshot);
  const slugs = new Map((await loadCategoryList()).data.map((category) => [category.id, category.slug]));
  const listings: Array<{ path: string; lastmod: string }> = [];
  for (const [key, scope] of index) {
    if (!hasEnoughDeals(scope)) continue;
    const [region, kind, id] = key.split(":") as [ListingRegion, ListingScope["kind"], string];
    if (kind === "store" && id === "myntra" && region === "INDIA") continue;
    const slug = kind === "category" ? slugs.get(id) : kind === "store" ? id : null;
    if (slug === undefined || (kind === "category" && slug === UNSORTED_CATEGORY)) continue;
    // The newest deal's date: when shoppers last saw a new deal on the page.
    listings.push({ path: listingPath({ kind, slug, region }), lastmod: new Date(scope.newest).toISOString() });
  }
  return listings.sort((left, right) => (left.path < right.path ? -1 : 1));
}

export interface DealListingLinks {
  categoryPath: string | null;
  storePath: string | null;
}

/** Where a deal page's category and store labels lead. Null leaves the label as plain text. */
export async function dealListingLinks(deal: {
  region: string;
  store: string | null;
  productUrl: string;
  category: { id: string; slug: string };
}): Promise<DealListingLinks> {
  const region = deal.region as ListingRegion;
  const snapshot = await peekDealIndexSnapshot();
  const index = snapshot ? scopeIndex(snapshot) : null;
  const hasPage = (kind: ListingScope["kind"], id: string) => hasEnoughDeals(index?.get(scopeKey(region, kind, id)));

  const { id, slug } = deal.category;
  const categoryPath = region === "INDIA"
    ? categoryHref(slug)
    : hasPage("category", id) ? listingPath({ kind: "category", slug, region }) : null;
  const storeKey = deal.store ? getCanonicalStoreKey(deal) : null;
  const storePath = !storeKey
    ? null
    : storeKey === "myntra" && region === "INDIA"
      ? MYNTRA_PATH
      : hasPage("store", storeKey) ? listingPath({ kind: "store", slug: storeKey, region }) : null;
  return { categoryPath, storePath };
}
