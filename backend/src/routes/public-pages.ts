import { Hono, type Context } from "hono";
import {
  HOME_BOOTSTRAP_DATA,
  HOME_INITIAL_DEALS_SLOT,
  HOME_SEED_QUERY,
  renderHomeFeedSkeleton,
  renderHomeFeedTiles,
} from "@savekaro/content/home-feed";
import {
  CATEGORIES_DATA,
  CATEGORIES_SLOT,
  CATEGORY_GRID_CLASS,
  categoryHref,
  renderCategorySkeleton,
  renderCategoryTiles,
} from "@savekaro/content/categories";
import { homeDealQuerySchema } from "../schemas";
import { CACHE_TTL } from "../config/constants";
import { setPublicCacheHeaders } from "../lib/http-cache";
import logger from "../lib/logger";
import { embedJson } from "../lib/embed-json";
import { readWebTemplate } from "../lib/web-document";
import { loadHomeBootstrap } from "../services/home-bootstrap";
import { loadCategoryList } from "./categories";

// Public documents built from the prerendered pages, with their first data in the HTML.
// nginx serves the static copy of each page if these routes fail.
const publicPages = new Hono();
const documentCacheSeconds = 60;
const homeSlot = `<div id="${HOME_INITIAL_DEALS_SLOT}">${renderHomeFeedSkeleton()}</div>`;
const categoriesSlot = `<div id="${CATEGORIES_SLOT}" class="${CATEGORY_GRID_CLASS}">${renderCategorySkeleton()}</div>`;

function fillTemplate(template: string, slot: string, filled: string, seed: string) {
  if (!template.includes(slot) || !template.includes("</body>")) {
    throw new Error("The public document template is missing an insertion point");
  }
  return template
    .replace(slot, () => filled)
    .replace("</body>", () => `${seed}</body>`);
}

function unavailable(c: Context, error: unknown, page: string) {
  logger.warn({ error, page }, "Could not render a public document");
  c.header("Cache-Control", "no-store");
  c.header("Retry-After", "30");
  return c.text("Page temporarily unavailable", 503);
}

publicPages.get("/", async (c) => {
  try {
    const template = await readWebTemplate("_home.html");
    // Links shared before categories had their own pages. Tracking parameters go along; on their
    // own they do not change the feed, so those URLs keep the embedded deals.
    const url = new URL(c.req.url);
    const category = url.searchParams.get("category");
    if (category !== null) {
      if ((await loadCategoryList()).data.some(({ slug }) => slug === category)) {
        url.searchParams.delete("category");
        c.header("Cache-Control", `public, max-age=${documentCacheSeconds}`);
        return c.redirect(`${categoryHref(category)}${url.search}`, 301);
      }
      setPublicCacheHeaders(c, { maxAge: documentCacheSeconds });
      return c.html(template);
    }
    const query = homeDealQuerySchema.parse(HOME_SEED_QUERY);
    const response = await loadHomeBootstrap(query);
    const html = fillTemplate(
      template,
      homeSlot,
      `<div id="${HOME_INITIAL_DEALS_SLOT}">${renderHomeFeedTiles(response.data.feed.data.map((deal) => ({ ...deal, dealPrice: deal.dealPrice?.toString() ?? null })))}</div>`,
      embedJson(HOME_BOOTSTRAP_DATA, { query: HOME_SEED_QUERY, response, loadedAt: Date.now() }),
    );
    setPublicCacheHeaders(c, { maxAge: documentCacheSeconds });
    return c.html(html);
  } catch (error) {
    return unavailable(c, error, "home");
  }
});

publicPages.get("/categories", async (c) => {
  try {
    const [template, response] = await Promise.all([
      readWebTemplate("_categories.html"),
      loadCategoryList(),
    ]);
    const html = fillTemplate(
      template,
      categoriesSlot,
      `<div id="${CATEGORIES_SLOT}" class="${CATEGORY_GRID_CLASS}">${renderCategoryTiles(response.data)}</div>`,
      embedJson(CATEGORIES_DATA, { categories: response.data, loadedAt: Date.now() }),
    );
    setPublicCacheHeaders(c, { maxAge: Math.min(documentCacheSeconds, CACHE_TTL.CATEGORIES) });
    return c.html(html);
  } catch (error) {
    return unavailable(c, error, "categories");
  }
});

export default publicPages;
