import { Hono, type Context } from "hono";
import {
  DEAL_LISTING_DATA,
  DEAL_LISTING_SLOT,
  isFeedListing,
  listingDescription,
  listingHeading,
  listingPosition,
  listingTitle,
  renderListingDeals,
  renderListingPages,
  renderListingRegions,
  type DealListing,
  type DealListingSeed,
} from "@savekaro/content/deal-listings";
import {
  HOME_INITIAL_DEALS_SLOT,
  HOME_SEED_QUERY,
  renderHomeFeedSkeleton,
  renderHomeFeedTiles,
} from "@savekaro/content/home-feed";
import { FRONTEND_URL, HEAD_MARKER, escapeHtml, renderHead } from "../lib/document-head";
import { embedJson } from "../lib/embed-json";
import { setPublicCacheHeaders } from "../lib/http-cache";
import logger from "../lib/logger";
import { notFoundResponse, successResponse } from "../lib/responses";
import { readWebTemplate } from "../lib/web-document";
import { dealQuerySchema } from "../schemas";
import { loadDealList } from "../services/deal-list";
import { loadDealListing, type ListedDeal } from "../services/deal-listings";

// The /deals, /category and /store documents, and the data the app loads for them.
const dealListings = new Hono();
const CACHE_SECONDS = 60;

// The prerendered markup these documents fill in; prerender.mjs fails the build if it changes.
const feedHeading = '<h1 class="sr-only">Deals and offers on SaveKaro</h1>';
const feedSlot = `<div id="${HOME_INITIAL_DEALS_SLOT}">${renderHomeFeedSkeleton()}</div>`;
const listingTemplateHeading = `<h1>${listingHeading({ kind: "all", label: "", region: "INDIA" })}</h1>`;
const listingSlot = `<div id="${DEAL_LISTING_SLOT}">${renderHomeFeedSkeleton()}</div>`;

const tile = <T extends { dealPrice?: unknown }>(deal: T) => ({ ...deal, dealPrice: deal.dealPrice?.toString() ?? null });

function fill(template: string, parts: Array<[string, string]>) {
  return parts.reduce((html, [marker, content]) => {
    if (!html.includes(marker)) throw new Error("The listing document template is missing an insertion point");
    return html.replace(marker, () => content);
  }, template);
}

async function renderListing(listing: DealListing<ListedDeal>, loadedAt: number) {
  const isFeed = isFeedListing(listing, listing.page);
  const [template, feed] = await Promise.all([
    readWebTemplate(isFeed ? "_feed.html" : "_listing.html"),
    isFeed
      ? loadDealList(dealQuerySchema.parse({ ...HOME_SEED_QUERY, [listing.kind]: listing.slug }))
      : null,
  ]);
  const seed: DealListingSeed = { listing, feed, loadedAt };
  const heading = escapeHtml(listingHeading(listing));
  const position = listingPosition(listing);
  const pages = renderListingPages(listing);
  return fill(template, [
    [HEAD_MARKER, renderHead({
      title: listingTitle(listing),
      description: listingDescription(listing),
      canonicalUrl: `${FRONTEND_URL}${listing.path}`,
      imageUrl: `${FRONTEND_URL}/og-image.webp`,
      type: "website",
      noindex: !listing.indexable,
    })],
    ...(feed
      ? [
          [feedHeading, `<h1 class="sr-only">${heading}</h1>`],
          [feedSlot, `<div id="${HOME_INITIAL_DEALS_SLOT}">${renderHomeFeedTiles(feed.data.map(tile))}</div>${pages}`],
        ] satisfies Array<[string, string]>
      : [
          [listingTemplateHeading, `<h1>${heading}</h1>${position ? `<p class="page-header-meta">${position}</p>` : ""}`],
          [listingSlot, `<div id="${DEAL_LISTING_SLOT}">${renderListingRegions(listing)}${renderListingDeals({
            ...listing, deals: listing.deals.map(tile), endedDeals: listing.endedDeals.map(tile),
          })}${pages}</div>`],
        ] satisfies Array<[string, string]>),
    ["</body>", `${embedJson(DEAL_LISTING_DATA, seed)}</body>`],
  ]);
}

async function listingDocument(c: Context) {
  try {
    const loadedAt = Date.now();
    const result = await loadDealListing(c.req.path);
    if (result.status === "moved") {
      c.header("Cache-Control", `public, max-age=${CACHE_SECONDS}`);
      return c.redirect(`${result.path}${new URL(c.req.url).search}`, 301);
    }
    if (result.status === "missing") {
      // nginx answers with the site's own 404 page.
      c.header("Cache-Control", "no-store");
      return c.text("Page not found", 404);
    }
    const html = await renderListing(result.listing, loadedAt);
    c.header("X-SaveKaro-Index", result.listing.indexable ? "listing" : "thin-listing");
    setPublicCacheHeaders(c, { maxAge: CACHE_SECONDS });
    return c.html(html);
  } catch (error) {
    logger.warn({ error, path: c.req.path }, "Could not render a deal listing");
    c.header("Cache-Control", "no-store");
    c.header("Retry-After", "30");
    return c.text("Page temporarily unavailable", 503);
  }
}

for (const path of ["/deals", "/deals/*", "/category/*", "/store/*"]) dealListings.get(path, listingDocument);

dealListings.get("/api/deals/listing", async (c) => {
  const result = await loadDealListing(c.req.query("path") ?? "");
  if (result.status !== "ok") {
    c.header("Cache-Control", "no-store");
    return c.json(notFoundResponse("Page"), 404);
  }
  setPublicCacheHeaders(c, { maxAge: CACHE_SECONDS });
  return c.json(successResponse(result.listing));
});

export default dealListings;
