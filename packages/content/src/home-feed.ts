import { formatDealPrice } from "./deal-seo";

export const HOME_INITIAL_DEALS_SLOT = "home-initial-deals";
export const HOME_BOOTSTRAP_DATA = "home-bootstrap-data";

/** The public home request whose response is embedded in the homepage HTML. */
export const HOME_SEED_QUERY = { region: "INDIA", sortBy: "newest", limit: 20 } as const;

export interface HomeFeedTileDeal {
  id: string;
  title: string;
  cleanTitle?: string | null;
  imageUrl?: string | null;
  dealPrice?: string | number | null;
  currency?: string | null;
  store?: string | null;
}

// Keep these class names in step with the feed's loading grid in Home.tsx.
const GRID_CLASS = "grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5";
const SKELETON_TILE_COUNT = 10;
const EAGER_IMAGE_COUNT = 4;

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function safeImageUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** The grey loading grid, unchanged from the original feed placeholder. */
export function renderHomeFeedSkeleton(): string {
  const tile = '<div class="space-y-2"><div class="h-44 w-full rounded-2xl bg-secondary/60"></div>' +
    '<div class="h-4 w-full rounded bg-secondary/70"></div><div class="h-4 w-2/3 rounded bg-secondary/70"></div></div>';
  return `<div class="${GRID_CLASS}">${tile.repeat(SKELETON_TILE_COUNT)}</div>`;
}

/** The same loading grid filled with the first page of public deals, as crawlable links. */
export function renderHomeFeedTiles(deals: HomeFeedTileDeal[], label = "Latest deals"): string {
  if (deals.length === 0) return renderHomeFeedSkeleton();
  return `<ul class="${GRID_CLASS}" aria-label="${escapeHtml(label)}">` + deals.map((deal, index) => {
    const href = `/deal/${encodeURIComponent(deal.id)}`;
    // Same text as the deal card: the cleaned title, else the posted one.
    const title = escapeHtml(deal.cleanTitle || deal.title);
    const image = safeImageUrl(deal.imageUrl);
    const price = formatDealPrice(deal.dealPrice, deal.currency || "INR");
    const store = deal.store?.trim();
    const meta = [price, store].filter(Boolean).map((part) => escapeHtml(part as string)).join(" · ");
    const loading = index < EAGER_IMAGE_COUNT
      ? `loading="eager"${index === 0 ? ' fetchpriority="high"' : ""}`
      : 'loading="lazy"';
    const media = image
      ? `<img src="${escapeHtml(image)}" alt="${title}" ${loading} decoding="async" width="400" height="352" class="h-44 w-full rounded-2xl bg-secondary/60 object-cover">`
      : '<span class="block h-44 w-full rounded-2xl bg-secondary/60"></span>';
    return `<li class="space-y-2"><a href="${href}" class="block" tabindex="-1" aria-hidden="true">${media}</a>` +
      `<h3 class="line-clamp-2 text-sm font-medium leading-5"><a href="${href}">${title}</a></h3>` +
      (meta ? `<p class="text-xs text-muted-foreground">${meta}</p>` : "") +
      "</li>";
  }).join("") + "</ul>";
}
