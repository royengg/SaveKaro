import { renderHomeFeedTiles, type HomeFeedTileDeal } from "./home-feed";

// Addresses, wording and markup of the deal listing pages, shared by the server documents and the app:
//   /deals            every listed deal
//   /category/:slug   one category
//   /store/:key       one store
// Each may be followed by /canada or /world (India has no suffix) and then /page/N from page 2.

export type ListingRegion = "INDIA" | "CANADA" | "WORLD";
export type ListingKind = "all" | "category" | "store";

export interface ListingScope {
  kind: ListingKind;
  /** The category slug or store key; null for all deals. */
  slug: string | null;
  region: ListingRegion;
}

export interface DealListing<TDeal = unknown> extends ListingScope {
  path: string;
  /** The category or store name; empty for all deals. */
  label: string;
  page: number;
  pages: number;
  indexable: boolean;
  /** Regions with their own /deals pages, India first. Only for all deals. */
  regions: ListingRegion[];
  /** Empty on a feed page, which shows the live feed instead. */
  deals: TDeal[];
  /** Finished deals kept for their price history. They come last, only among all deals. */
  endedDeals: TDeal[];
}

/** What the server embeds in a listing document. */
export interface DealListingSeed<TDeal = unknown, TFeed = unknown> {
  listing: DealListing<TDeal>;
  /** The first page of the live feed, on a feed page. */
  feed: TFeed | null;
  loadedAt: number;
}

export const DEAL_LISTING_DATA = "deal-listing-data";
export const DEAL_LISTING_SLOT = "public-deal-listing";

const REGION_SUFFIX: Record<ListingRegion, string> = { INDIA: "", CANADA: "/canada", WORLD: "/world" };
const REGION_NAME: Record<ListingRegion, string> = { INDIA: "India", CANADA: "Canada", WORLD: "World" };
const IN_REGION: Record<ListingRegion, string> = { INDIA: "in India", CANADA: "in Canada", WORLD: "worldwide" };
const LISTING_PATH = /^\/(?:deals|(category|store)\/([a-z0-9]+(?:-[a-z0-9]+)*))(?:\/(canada|world))?(?:\/page\/([1-9]\d{0,3}))?$/;

export function listingPath(scope: ListingScope, page = 1): string {
  const base = scope.kind === "all" ? "/deals" : `/${scope.kind}/${scope.slug}`;
  return `${base}${REGION_SUFFIX[scope.region]}${page > 1 ? `/page/${page}` : ""}`;
}

/** The listing a path asks for. Its own address is listingPath(), which can differ for page 1. */
export function parseListingPath(path: string): { scope: ListingScope; page: number } | null {
  const match = LISTING_PATH.exec(path);
  if (!match) return null;
  const [, kind, slug, region, page] = match;
  return {
    scope: {
      kind: (kind as "category" | "store" | undefined) ?? "all",
      slug: slug ?? null,
      region: region === "canada" ? "CANADA" : region === "world" ? "WORLD" : "INDIA",
    },
    page: page ? Number(page) : 1,
  };
}

/** The homepage feed with one filter on: the first page of a category or store in India. */
export function isFeedListing(scope: ListingScope, page: number): boolean {
  return scope.kind !== "all" && scope.region === "INDIA" && page === 1;
}

export function categoryHref(slug: string) {
  return `/category/${slug}`;
}

export function listingRegionName(region: ListingRegion) {
  return REGION_NAME[region];
}

/** A readable name for an address until the real one loads: "home-kitchen" gives "Home Kitchen". */
export function provisionalLabel({ slug }: Pick<ListingScope, "slug">): string {
  return (slug ?? "").replace(/(^|-)([a-z])/g, (_match, dash: string, letter: string) => `${dash && " "}${letter.toUpperCase()}`);
}

type ListingText = Pick<DealListing, "kind" | "label" | "region" | "page" | "pages">;

export function listingHeading({ kind, label, region }: Pick<ListingText, "kind" | "label" | "region">): string {
  return `${kind === "all" ? "Latest deals" : `${label} deals`} ${IN_REGION[region]}`;
}

export function listingPosition({ page, pages }: Pick<ListingText, "page" | "pages">): string | null {
  return pages > 1 ? `Page ${page} of ${pages}` : null;
}

export function listingTitle(listing: Omit<ListingText, "pages">): string {
  return `${listingHeading(listing)}${listing.page > 1 ? `, page ${listing.page}` : ""} | SaveKaro`;
}

export function listingDescription(listing: Omit<ListingText, "pages">): string {
  const { kind, label, region, page } = listing;
  const where = IN_REGION[region];
  const offers = kind === "all"
    ? `Browse deals ${where} from every store on SaveKaro, newest first.`
    : kind === "store"
      ? `Browse ${label} deals ${where} on SaveKaro, newest first, with listed prices and discounts.`
      : `Browse ${label.toLowerCase()} deals ${where} on SaveKaro, newest first, from the stores shoppers post about.`;
  return `${offers}${page > 1 ? ` Page ${page}.` : ""} Check the final price with the store before you buy.`;
}

/**
 * Page numbers to link from one page: its neighbours, the ends and evenly spaced stops, so any page
 * is at most two links from the first. null marks a gap.
 */
export function listingPageLinks(page: number, pages: number): Array<number | null> {
  const step = [5, 10, 20, 50, 100, 200, 500, 1_000].find((size) => pages / size <= 12) ?? 1_000;
  const shown: Array<number | null> = [];
  let previous = 0;
  for (let number = 1; number <= pages; number += 1) {
    if (number !== 1 && number !== pages && Math.abs(number - page) > 2 && number % step !== 0) continue;
    if (number - previous > 1) shown.push(null);
    shown.push(number);
    previous = number;
  }
  return shown;
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export const LISTING_PAGES_CLASS = "listing-pages";
export const LISTING_ENDED_TITLE_CLASS = "listing-ended";
export const LISTING_ENDED_TITLE = "Ended deals with price history";

/** Server markup for the page links. Matches ListingPages.tsx. */
export function renderListingPages(listing: ListingScope & Pick<DealListing, "page" | "pages">): string {
  if (listing.pages < 2) return "";
  return `<nav class="${LISTING_PAGES_CLASS}" aria-label="More pages of deals">` +
    listingPageLinks(listing.page, listing.pages).map((number) => number === null
      ? '<span aria-hidden="true">…</span>'
      : `<a href="${escapeHtml(listingPath(listing, number))}"${number === listing.page ? ' aria-current="page"' : ""}>${number}</a>`)
      .join("") +
    "</nav>";
}

/** Server markup for the region links above all deals. */
export function renderListingRegions(listing: Pick<DealListing, "kind" | "region" | "regions">): string {
  if (listing.kind !== "all" || listing.regions.length < 2) return "";
  return '<nav class="content-tabs scrollbar-hide mb-4" aria-label="Deals by region">' +
    listing.regions.map((region) =>
      `<a href="${listingPath({ kind: "all", slug: null, region })}"${region === listing.region ? ' aria-current="page"' : ""}>${REGION_NAME[region]}</a>`)
      .join("") +
    "</nav>";
}

/** Server markup for a listing's deals: the same tiles the homepage shows before its feed is ready. */
export function renderListingDeals(listing: DealListing<HomeFeedTileDeal>): string {
  const ended = listing.endedDeals.length > 0
    ? `<h2 class="${LISTING_ENDED_TITLE_CLASS}">${LISTING_ENDED_TITLE}</h2>${renderHomeFeedTiles(listing.endedDeals, LISTING_ENDED_TITLE)}`
    : "";
  return (listing.deals.length > 0 || !ended ? renderHomeFeedTiles(listing.deals) : "") + ended;
}
