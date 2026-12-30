import { beforeEach, describe, expect, mock, test } from "bun:test";
import { DEAL_LISTING_SLOT } from "@savekaro/content/deal-listings";
import { HOME_INITIAL_DEALS_SLOT, renderHomeFeedSkeleton } from "@savekaro/content/home-feed";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.now();
const SITE = "https://savekaro.online";

const categories = [
  { id: "c_fashion", name: "Fashion", slug: "fashion", icon: null, color: null, dealCount: 90 },
  { id: "c_home", name: "Home & Kitchen", slug: "home-kitchen", icon: null, color: null, dealCount: 3 },
  { id: "c_other", name: "Other", slug: "other", icon: null, color: null, dealCount: 40 },
];

type Row = Record<string, any> & { id: string };
let rows: Row[] = [];
let history: Array<{ dealId: string; price: number; createdAt: Date }> = [];
let pageReads: number[] = [];
let snapshotBuilds = 0;
let databaseDown = false;
let templates: Record<string, string> = {};

let serial = 0;
/** A recent, indexable deal, each an hour older than the last. */
function add(overrides: Record<string, unknown> = {}) {
  const number = serial++;
  const id = `d${String(number).padStart(4, "0")}`;
  const row: Row = {
    id, title: `Philips Air Fryer model ${id}`, cleanTitle: null, brand: null, description: null,
    store: "Amazon", storeKey: "amazon", categoryId: "c_other", region: "INDIA", currency: "INR", source: "REDDIT",
    discountPercent: 10, dealPrice: 499, originalPrice: 999, imageUrl: null, merchantImage: null,
    productUrl: `https://www.amazon.in/dp/B0${id.toUpperCase().padEnd(8, "0")}`,
    status: "ACTIVE", isActive: true, expiresAt: null, titleProcessedAt: null,
    createdAt: new Date(NOW - (number + 1) * HOUR), upvoteCount: 0, clickCount: 0, commentCount: 0, redditScore: 0,
    submittedBy: null,
    ...overrides,
  };
  row.category = categories.find(({ id: categoryId }) => categoryId === row.categoryId);
  rows.push(row);
  return row;
}
const many = (count: number, overrides: Record<string, unknown> = {}) => Array.from({ length: count }, () => add(overrides));

mock.module("../lib/prisma", () => ({
  default: {
    deal: {
      count: async ({ where }: any) => {
        if (where.status === "FAKE") snapshotBuilds += 1;
        return rows.filter((row) => (where.status === "FAKE" ? row.status === "FAKE" : row.status !== "FAKE" && !row.store)).length;
      },
      findUnique: async ({ where }: any) => rows.find((row) => row.id === where.id) ?? null,
      findMany: async ({ where }: any) => {
        if (databaseDown) throw new Error("database unavailable");
        if (!where.OR) return rows.filter((row) => row.status !== "FAKE" && row.store);
        const [current, ended] = where.OR;
        pageReads.push(current.id.in.length + ended.id.in.length);
        // Out of order, as a database may return them.
        return rows.filter((row) =>
          (current.id.in.includes(row.id) && row.isActive && row.status === "ACTIVE") ||
          (ended.id.in.includes(row.id) && row.status !== "FAKE"));
      },
    },
    priceHistory: {
      aggregate: async () => ({ _count: { _all: 0 }, _min: { price: null }, _max: { price: null, createdAt: null } }),
      groupBy: async () => [...Map.groupBy(history, (entry) => entry.dealId)].map(([dealId, entries]) => ({
        dealId,
        _count: { _all: entries.length },
        _min: { price: Math.min(...entries.map(({ price }) => price)) },
        _max: { price: Math.max(...entries.map(({ price }) => price)), createdAt: entries.at(-1)!.createdAt },
      })),
    },
  },
}));
mock.module("../lib/cache", () => ({
  cacheGetOrSet: async (_key: string, _ttl: number, load: () => Promise<unknown>) => load(),
  cacheGet: async () => null,
  cacheSet: async () => {},
}));
mock.module("../lib/logger", () => ({ default: { info() {}, warn() {}, error() {}, debug() {} } }));
mock.module("./categories", () => ({ loadCategoryList: async () => ({ success: true, data: categories }) }));
mock.module("../lib/web-document", () => ({
  readWebTemplate: async (file = "_application.html") => {
    if (!templates[file]) throw new Error(`missing template ${file}`);
    return templates[file];
  },
}));
// The live feed: the newest active deals, whether or not search lists them.
mock.module("../services/deal-list", () => ({
  loadDealList: async (query: any) => ({
    success: true,
    data: rows.filter((row) => row.region === query.region && row.isActive &&
      (!query.category || row.category.slug === query.category) && (!query.store || row.storeKey === query.store)).slice(0, query.limit),
    pagination: { page: 1, limit: query.limit, total: 1, totalPages: 1, hasMore: false },
  }),
}));

const { default: listings } = await import("./deal-listings");
const { default: dealPreview } = await import("./deal-preview");
const { forgetDealIndexSnapshot } = await import("../services/deal-indexing");
const { LISTING_PAGE_SIZE, MIN_LISTING_DEALS } = await import("../services/deal-listings");

const get = (path: string) => listings.request(path);
const html = async (path: string) => (await get(path)).text();
const anchors = (text: string) => [...text.replace(/<script[\s\S]*?<\/script>/g, "").matchAll(/<a href="([^"]+)"/g)].map((match) => match[1]);
const dealIds = (text: string) => [...new Set(anchors(text).filter((href) => href.startsWith("/deal/")).map((href) => href.slice(6)))];
const canonicals = (text: string) => [...text.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((match) => match[1]);
const noindex = (text: string) => /<meta name="robots" content="[^"]*noindex/.test(text);
const seedOf = (text: string) => JSON.parse(text.match(/id="deal-listing-data">(.*?)<\/script>/s)![1]);
const sitemap = async () => [...(await (await dealPreview.request("/sitemap-deals.xml")).text())
  .matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)</g)].map((match) => ({ path: match[1].replace(SITE, ""), lastmod: match[2] }));

beforeEach(() => {
  forgetDealIndexSnapshot();
  rows = [];
  history = [];
  pageReads = [];
  snapshotBuilds = 0;
  databaseDown = false;
  serial = 0;
  const shell = (body: string) => `<html><head><!-- savekaro:metadata --></head><body><div id="root">${body}</div></body></html>`;
  templates = {
    "_application.html": shell(""),
    "_feed.html": shell(`<h1 class="sr-only">Deals and offers on SaveKaro</h1><div id="${HOME_INITIAL_DEALS_SLOT}">${renderHomeFeedSkeleton()}</div>`),
    "_listing.html": shell(`<h1>Latest deals in India</h1><div id="${DEAL_LISTING_SLOT}">${renderHomeFeedSkeleton()}</div>`),
  };
  many(70, { categoryId: "c_fashion" });
  many(5, { categoryId: "c_home", store: "Croma", storeKey: "croma" });
  many(12, { store: "Myntra", storeKey: "myntra" });
  many(9, { region: "WORLD", store: "Best Buy", storeKey: "bestbuy", currency: "USD" });
  // Never listed: no product name, and removed by a moderator.
  add({ title: "@137 🔥" });
  add({ status: "FAKE" });
});

describe("crawlable pagination", () => {
  test("splits the deals into pages, newest first, without gaps or repeats", async () => {
    const seen: string[] = [];
    for (const path of ["/deals", "/deals/page/2", "/deals/page/3"]) {
      const response = await get(path);
      expect(response.status, path).toBe(200);
      const text = await response.text();
      expect(noindex(text), path).toBe(false);
      expect(canonicals(text), path).toEqual([`${SITE}${path}`]);
      seen.push(...dealIds(text));
    }
    expect(seen).toEqual(rows.filter((row) => row.region === "INDIA" && row.status === "ACTIVE" && !row.title.startsWith("@")).map(({ id }) => id));
    expect((await html("/deals/page/2"))).toContain("Page 2 of 3");
  });

  test("invalid and out-of-range pages are real 404s, and page one has one address", async () => {
    for (const path of ["/deals/page/4", "/deals/page/9999", "/deals/page/0", "/deals/page/02", "/deals/page/x",
      "/deals/page/2/page/2", "/deals/india", "/deals/nope", "/category/nope", "/category/", "/store/", "/store/bitly",
      "/category/fashion/page/4", "/category/%3Cscript%3E", "/store/amazon/nope"]) {
      expect((await get(path)).status, path).toBe(404);
    }
    for (const [from, to] of [["/deals/page/1", "/deals"], ["/deals/", "/deals"], ["/category/Fashion/Page/2/", "/category/fashion/page/2"],
      ["/category/fashion/page/1?utm_source=x", "/category/fashion?utm_source=x"]]) {
      const response = await get(from);
      expect(response.status, from).toBe(301);
      expect(response.headers.get("location"), from).toBe(to);
    }
  });

  test("a page view reads one page of deals and reuses the sitemap's snapshot", async () => {
    await get("/deals");
    await get("/deals/page/2");
    await get("/category/fashion/page/2");
    await dealPreview.request("/sitemap-deals.xml");
    expect(snapshotBuilds).toBe(1);
    expect(pageReads).toEqual([LISTING_PAGE_SIZE, LISTING_PAGE_SIZE, LISTING_PAGE_SIZE]);
  });

  test("the app starts from the deals in the HTML", async () => {
    const text = await html("/deals/page/2");
    const { listing, feed } = seedOf(text);
    expect(listing.deals.map(({ id }: Row) => id)).toEqual(dealIds(text));
    expect(listing).toMatchObject({ path: "/deals/page/2", page: 2, pages: 3, indexable: true });
    expect(feed).toBeNull();
    const api = await (await get("/api/deals/listing?path=/deals/page/2")).json();
    expect(api.data).toEqual(listing);
    expect((await get("/api/deals/listing?path=/deals/page/9")).status).toBe(404);
    expect((await get("/api/deals/listing")).status).toBe(404);
  });

  test("stored text cannot leave the page or its data", async () => {
    rows[0].title = 'Philips Fryer </script><script>alert(1)</script> "x"';
    expect(await html("/deals")).not.toContain("<script>alert");
  });

  test("a failure is a temporary 503, never a 404 or noindex", async () => {
    templates["_listing.html"] = "<html></html>";
    expect((await get("/deals")).status).toBe(503);
    forgetDealIndexSnapshot();
    databaseDown = true;
    const response = await get("/deals");
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
  });
});

describe("category and store pages", () => {
  test("open as the live feed, with links to the category's own pages", async () => {
    const text = await html("/category/fashion");
    expect(text).toContain("<title>Fashion deals in India | SaveKaro</title>");
    expect(text).toContain('<h1 class="sr-only">Fashion deals in India</h1>');
    expect(canonicals(text)).toEqual([`${SITE}/category/fashion`]);
    expect(noindex(text)).toBe(false);
    expect(dealIds(text).length).toBe(20);
    expect(anchors(text)).toContain("/category/fashion/page/2");
    expect(seedOf(text).feed.data.map(({ id }: Row) => id)).toEqual(dealIds(text));
    // The next page continues the category, not every deal.
    for (const id of dealIds(await html("/category/fashion/page/2"))) {
      expect(rows.find((row) => row.id === id)!.categoryId).toBe("c_fashion");
    }
  });

  test("small categories and the unsorted one stay usable but out of search", async () => {
    for (const path of ["/category/home-kitchen", "/category/other", "/store/croma"]) {
      const response = await get(path);
      expect(response.status, path).toBe(200);
      expect(noindex(await response.text()), path).toBe(true);
      expect(response.headers.get("x-savekaro-index"), path).toBe("thin-listing");
    }
    expect(5).toBeLessThan(MIN_LISTING_DEALS);
  });

  test("a store has one address, and a store without deals has none", async () => {
    expect((await get("/store/amazon")).status).toBe(200);
    for (const alias of ["/store/amzn", "/store/AMAZON"]) {
      const response = await get(alias);
      expect(response.status, alias).toBe(301);
      expect(response.headers.get("location"), alias).toBe("/store/amazon");
    }
    // Names that only contain an alias are other stores.
    for (const path of ["/store/amazonia", "/store/flipkart"]) expect((await get(path)).status, path).toBe(404);
  });

  test("Myntra deals in India keep their existing page", async () => {
    for (const path of ["/store/myntra", "/store/myntr"]) {
      expect((await get(path)).headers.get("location"), path).toBe("/myntra-deals");
    }
    expect((await sitemap()).map(({ path }) => path)).not.toContain("/store/myntra");
  });

  test("regions stay apart", async () => {
    expect((await get("/store/bestbuy")).status).toBe(404);
    const world = await html("/store/bestbuy/world");
    expect(world).toContain("Best Buy deals worldwide");
    expect(dealIds(world).every((id) => rows.find((row) => row.id === id)!.region === "WORLD")).toBe(true);
    expect(dealIds(await html("/deals/world")).length).toBe(9);
    expect((await get("/deals/canada/page/2")).status).toBe(404);
    const tabs = anchors(await html("/deals")).filter((href) => /^\/deals(\/\w+)?$/.test(href));
    expect(tabs).toContain("/deals/world");
    expect(tabs).not.toContain("/deals/canada");
  });
});

describe("discovery", () => {
  test("links from /deals alone reach every deal in the sitemap, and no dead page", async () => {
    // A finished deal whose price history keeps it in search is not in any feed.
    const ended = add({ isActive: false, createdAt: new Date(NOW - 200 * DAY) });
    for (const price of [900, 700, 800]) history.push({ dealId: ended.id, price, createdAt: new Date(NOW - 100 * DAY) });
    const reached = new Set<string>();
    const queue = ["/deals"];
    for (const path of queue) {
      const response = await get(path);
      expect(response.status, path).toBe(200);
      for (const href of anchors(await response.text())) {
        if (href.startsWith("/deal/")) reached.add(href);
        else if (!queue.includes(href)) queue.push(href);
      }
    }
    const listed = (await sitemap()).map(({ path }) => path);
    const deals = listed.filter((path) => path.startsWith("/deal/"));
    expect(deals).toContain(`/deal/${ended.id}`);
    expect([...reached].sort()).toEqual([...deals].sort());
    expect(await html("/deals/page/3")).toContain("Ended deals with price history");
  });

  test("the sitemap adds first pages worth a visit, dated by their newest deal", async () => {
    const extra = (await sitemap()).filter(({ path }) => !path.startsWith("/deal/"));
    expect(extra.map(({ path }) => path)).toEqual([
      "/category/fashion", "/deals", "/deals/world", "/store/amazon", "/store/bestbuy/world",
    ]);
    expect(extra.find(({ path }) => path === "/deals")!.lastmod).toBe(rows[0].createdAt.toISOString());
    for (const { path } of extra) {
      const text = await html(path);
      expect(noindex(text), path).toBe(false);
      expect(canonicals(text), path).toEqual([`${SITE}${path}`]);
    }
  });

  test("a deal page links its store and category, but not to thin or missing pages", async () => {
    await dealPreview.request("/sitemap-deals.xml");
    const links = async (row: Row) => anchors(await (await dealPreview.request(`/deal/${row.id}`, { headers: { "X-SaveKaro-Document": "app" } })).text())
      .filter((href) => /^\/(store|category|myntra)/.test(href));
    expect(await links(rows[0])).toEqual(["/store/amazon", "/category/fashion"]);
    expect(await links(rows.find((row) => row.storeKey === "croma")!)).toEqual(["/category/home-kitchen"]);
    expect(await links(rows.find((row) => row.storeKey === "myntra")!)).toEqual(["/myntra-deals", "/category/other"]);
    expect(await links(rows.find((row) => row.region === "WORLD")!)).toEqual(["/store/bestbuy/world", "/category/other/world"]);
  });
});
