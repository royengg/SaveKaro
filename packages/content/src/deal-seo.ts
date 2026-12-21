// Shared by the server-rendered deal document, the deal sitemap and the React deal page,
// so crawlers see the same title, description and indexing decision before and after rendering.

export interface DealSeoInput {
  title: string;
  cleanTitle?: string | null;
  description?: string | null;
  store?: string | null;
  productUrl: string;
  dealPrice?: string | number | null;
  originalPrice?: string | number | null;
  discountPercent?: number | null;
  currency?: string | null;
  status?: string | null;
  isActive?: boolean | null;
  expiresAt?: string | Date | null;
  createdAt: string | Date;
}

/**
 * Evidence about a deal that is not on the deal row itself. The backend loads it; the browser
 * receives only the decision, so both always agree.
 */
export interface DealIndexSignals {
  /**
   * The last conclusive merchant-page check for the deal's current link:
   * "verified" when the store showed the product listing, "unavailable" when the store did not
   * show that product (missing page or a redirect elsewhere). Bot checks, rate limits, timeouts
   * and checks that never ran are "unknown" and count neither way.
   */
  listing?: "verified" | "unavailable" | "unknown";
  /** Price history shoppers see on the deal page. */
  priceHistory?: { points: number; distinctPrices: number } | null;
}

/** Why a deal page is offered to search engines. */
export type DealIndexedReason = "verified-listing" | "price-history" | "recent";

/** Why a deal page stays reachable but is marked noindex. */
export type DealExcludedReason =
  | "removed"
  | "inactive"
  | "expired"
  | "no-merchant"
  | "thin-title"
  | "listing-unavailable"
  | "unverified"
  | "duplicate";

export type DealIndexReason = DealIndexedReason | DealExcludedReason;

const INDEXED_REASONS: ReadonlySet<DealIndexReason> = new Set(["verified-listing", "price-history", "recent"]);

/**
 * How long a deal can be indexed on the strength of its own post when the store has not
 * confirmed the listing and it has no price history. Verified and tracked deals have no age limit.
 */
export const UNVERIFIED_DEAL_INDEX_DAYS = 30;

/**
 * Price history that is worth a search visit: the deal page charts it once there are two points,
 * and three points with at least two prices show a real trend rather than a single change.
 */
export const USEFUL_PRICE_HISTORY = { points: 3, distinctPrices: 2 } as const;
const DAY_MS = 86_400_000;

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$", EUR: "€", GBP: "£", CAD: "C$", AUD: "A$", INR: "₹",
};

// Words that say nothing about which product a deal is for.
const FILLER_WORDS = new Set([
  "the", "and", "for", "with", "from", "only", "just", "now", "get", "buy", "off", "flat",
  "deal", "deals", "offer", "offers", "price", "prices", "sale", "loot", "hot", "best",
  "today", "todays", "tonight", "new", "hour", "this", "these", "top", "great", "steal",
  "discount", "lowest", "low", "cheap", "free", "shipping", "coupon", "code", "bank",
  "amazon", "myntra", "flipkart", "rs", "inr", "usd", "cad", "all", "here", "check", "out",
]);

function toTime(value: string | Date | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function toAmount(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const amount = typeof value === "number" ? value : Number.parseFloat(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function stripMarkup(value: string): string {
  return value
    .replace(/<[^>]*>?/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function withoutUrls(value: string): string {
  return value.replace(/\b(?:https?:\/\/|www\.)\S+/gi, " ").replace(/\s+/g, " ").trim();
}

/** The title shoppers see on cards: the cleaned title when available. */
export function dealDisplayTitle(deal: Pick<DealSeoInput, "title" | "cleanTitle">): string {
  return stripMarkup(deal.cleanTitle || "") || stripMarkup(deal.title) || "SaveKaro deal";
}

/** Words that identify a product, ignoring prices, emoji and generic deal vocabulary. */
export function productWords(title: string): string[] {
  const words = withoutUrls(title)
    .normalize("NFKD")
    .toLowerCase()
    .match(/[a-z][a-z0-9]{2,}/g) ?? [];
  return [...new Set(words.filter((word) => !FILLER_WORDS.has(word)))];
}

export function hasMeaningfulTitle(title: string): boolean {
  return productWords(title).length >= 2;
}

function isRedditDestination(productUrl: string): boolean {
  try {
    const host = new URL(productUrl).hostname.toLowerCase();
    return /(^|\.)(reddit\.com|redd\.it|redditmedia\.com)$/.test(host);
  } catch {
    return true;
  }
}

export function hasUsefulPriceHistory(signals: DealIndexSignals): boolean {
  const history = signals.priceHistory;
  return !!history &&
    history.points >= USEFUL_PRICE_HISTORY.points &&
    history.distinctPrices >= USEFUL_PRICE_HISTORY.distinctPrices;
}

export function isIndexedReason(reason: DealIndexReason): reason is DealIndexedReason {
  return INDEXED_REASONS.has(reason);
}

/**
 * The indexing decision for one deal page. Age alone never excludes a deal: it only limits how
 * long a deal can be indexed without any evidence beyond its own post. Duplicates are resolved
 * across deals by the backend, which can turn an indexed reason into "duplicate".
 */
export function dealIndexability(
  deal: DealSeoInput,
  signals: DealIndexSignals = {},
  now = Date.now(),
): DealIndexReason {
  if (deal.status === "FAKE") return "removed";
  if (!deal.store?.trim() || isRedditDestination(deal.productUrl)) return "no-merchant";
  if (!hasMeaningfulTitle(dealDisplayTitle(deal))) return "thin-title";

  const history = hasUsefulPriceHistory(signals);
  // A finished deal is still worth a visit when its page shows how the price moved.
  if (deal.isActive === false || (deal.status && deal.status !== "ACTIVE")) return history ? "price-history" : "inactive";
  const expiresAt = toTime(deal.expiresAt);
  if (expiresAt !== null && expiresAt <= now) return history ? "price-history" : "expired";

  if (signals.listing === "verified") return "verified-listing";
  if (history) return "price-history";
  if (signals.listing === "unavailable") return "listing-unavailable";

  const createdAt = toTime(deal.createdAt);
  if (createdAt !== null && now - createdAt <= UNVERIFIED_DEAL_INDEX_DAYS * DAY_MS) return "recent";
  return "unverified";
}

export function isDealIndexable(deal: DealSeoInput, signals: DealIndexSignals = {}, now = Date.now()): boolean {
  return isIndexedReason(dealIndexability(deal, signals, now));
}

export function formatDealPrice(value: string | number | null | undefined, currency = "INR"): string | null {
  const amount = toAmount(value);
  if (amount === null) return null;
  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  const locale = currency === "INR" ? "en-IN" : "en-US";
  return `${symbol}${amount.toLocaleString(locale, { maximumFractionDigits: 2 })}`;
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  const cut = value.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Page title without the site suffix. Adds the store only when the title does not already name it. */
export function dealPageTitle(deal: DealSeoInput): string {
  const title = dealDisplayTitle(deal);
  const store = deal.store?.trim();
  const withStore = store && !title.toLowerCase().includes(store.toLowerCase())
    ? `${title} at ${store}`
    : title;
  return truncate(withStore, 90);
}

/**
 * A factual summary built only from stored deal fields. A pasted description is used when it
 * says more than a bare link.
 */
export function dealMetaDescription(deal: DealSeoInput): string {
  const title = dealDisplayTitle(deal);
  const currency = deal.currency || "INR";
  const price = formatDealPrice(deal.dealPrice, currency);
  const original = formatDealPrice(deal.originalPrice, currency);
  const dealAmount = toAmount(deal.dealPrice);
  const originalAmount = toAmount(deal.originalPrice);
  const store = deal.store?.trim();

  const facts: string[] = [];
  let offer = store ? `${title} on ${store}` : title;
  if (price) {
    offer += ` for ${price}`;
    if (original && originalAmount !== null && dealAmount !== null && originalAmount > dealAmount) {
      offer += ` (was ${original})`;
    }
  }
  facts.push(`${offer}.`);
  if (typeof deal.discountPercent === "number" && deal.discountPercent > 0 && deal.discountPercent < 100) {
    facts.push(`${deal.discountPercent}% off.`);
  }

  const pasted = withoutUrls(stripMarkup(deal.description ?? ""));
  if (pasted.length >= 40 && productWords(pasted).length >= 4) {
    facts.push(pasted);
  } else {
    facts.push("Check the latest price and coupon terms with the store.");
  }
  return truncate(facts.join(" "), 180);
}
