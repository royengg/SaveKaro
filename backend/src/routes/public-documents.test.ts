import { beforeEach, describe, expect, mock, test } from "bun:test";
import { HOME_INITIAL_DEALS_SLOT, renderHomeFeedSkeleton } from "@savekaro/content/home-feed";
import { CATEGORIES_SLOT, CATEGORY_GRID_CLASS, renderCategorySkeleton } from "@savekaro/content/categories";

const HOUR = 3_600_000;
const decimal = (value: number) => ({ toString: () => value.toFixed(2), toJSON: () => value.toFixed(2) });

type Row = Record<string, unknown> & { id: string };
type HistoryRow = { dealId: string; price: number; createdAt: Date };
let dealRows: Row[] = [];
let historyRows: HistoryRow[] = [];
let snapshotBuilds = 0;
let failLookup = false;
let templates: Record<string, string> = {};

const appTemplate = "<!doctype html><html><head><!-- savekaro:metadata --></head><body><div id=\"root\"></div></body></html>";
const defaultTemplates = () => ({
  "_application.html": appTemplate,
  "_home.html": `<html><head><title>SaveKaro</title></head><body><main><div id="${HOME_INITIAL_DEALS_SLOT}">${renderHomeFeedSkeleton()}</div></main></body></html>`,
  "_categories.html": `<html><head><title>Categories</title></head><body><div id="${CATEGORIES_SLOT}" class="${CATEGORY_GRID_CLASS}">${renderCategorySkeleton()}</div></body></html>`,
});

function row(id: string, overrides: Record<string, unknown> = {}): Row {
  return {
    id,
    title: "Livpure Zencool Personal Air Cooler 48L",
    cleanTitle: null,
    description: null,
    store: "Amazon",
    discountPercent: 42,
    dealPrice: decimal(5799),
    originalPrice: decimal(9990),
    currency: "INR",
    imageUrl: "https://images.example.com/cooler.jpg",
    merchantImage: null,
    productUrl: `https://www.amazon.in/dp/B0${id.toUpperCase().padEnd(8, "0").slice(0, 8)}`,
    region: "INDIA",
    status: "ACTIVE",
    isActive: true,
    expiresAt: null,
    createdAt: new Date(Date.now() - 2 * HOUR),
    titleProcessedAt: null,
    category: { id: "c1", name: "Fashion", slug: "fashion", icon: null, color: null },
    ...overrides,
  };
}

type Order = Record<string, "asc" | "desc">;
function sortRows(rows: Row[], orderBy: Order | Order[] = []) {
  const orders = [orderBy].flat();
  return [...rows].sort((a, b) => {
    for (const order of orders) {
      const [field, direction] = Object.entries(order)[0];
      const left = a[field] instanceof Date ? (a[field] as Date).getTime() : String(a[field]);
      const right = b[field] instanceof Date ? (b[field] as Date).getTime() : String(b[field]);
      if (left !== right) return (left < right ? -1 : 1) * (direction === "desc" ? -1 : 1);
    }
    return 0;
  });
}
function countDeals(where: { status?: string | { not: string }; store?: null }) {
  return dealRows.filter((deal) =>
    (typeof where.status === "string" ? deal.status === where.status : deal.status !== where.status?.not) &&
    (where.store !== null || deal.store == null)).length;
}
function historySummary(rows: HistoryRow[]) {
  const prices = rows.map((entry) => entry.price);
  return {
    _count: { _all: rows.length },
    _min: { price: rows.length ? decimal(Math.min(...prices)) : null },
    _max: {
      price: rows.length ? decimal(Math.max(...prices)) : null,
      createdAt: rows.length ? new Date(Math.max(...rows.map((entry) => entry.createdAt.getTime()))) : null,
    },
  };
}

mock.module("../lib/prisma", () => ({
  default: {
    deal: {
      count: async ({ where }: { where: { status?: string | { not: string }; store?: null } }) => {
        if (where.status === "FAKE") snapshotBuilds += 1;
        return countDeals(where);
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (failLookup) throw new Error("database unavailable");
        return dealRows.find((deal) => deal.id === where.id) ?? null;
      },
      findMany: async ({ where = {}, orderBy, take, cursor, skip = 0 }: {
        where?: { status?: { not: string }; store?: { not: null } };
        orderBy?: Order | Order[];
        take?: number;
        cursor?: { id: string };
        skip?: number;
      }) => {
        let rows = sortRows(dealRows.filter((deal) =>
          (!where.status || deal.status !== where.status.not) && (!where.store || deal.store != null)), orderBy);
        if (cursor) rows = rows.slice(rows.findIndex((deal) => deal.id === cursor.id));
        return rows.slice(skip, take === undefined ? undefined : skip + take);
      },
    },
    priceHistory: {
      aggregate: async ({ where }: { where: { dealId: string } }) =>
        historySummary(historyRows.filter((entry) => entry.dealId === where.dealId)),
      groupBy: async () => {
        const groups = Map.groupBy(historyRows, (entry) => entry.dealId);
        return [...groups].filter(([, rows]) => rows.length > 1)
          .map(([dealId, rows]) => ({ dealId, ...historySummary(rows) }));
      },
    },
    category: { findMany: async () => [] },
  },
}));
mock.module("../lib/cache", () => ({
  cacheGetOrSet: async (_key: string, _ttl: number, load: () => Promise<unknown>) => load(),
  cacheGet: async () => null,
  cacheSet: async () => {},
}));
mock.module("../lib/web-document", () => ({
  readWebTemplate: async (file = "_application.html") => {
    const template = templates[file];
    if (!template) throw new Error(`missing template ${file}`);
    return template;
  },
}));
mock.module("../lib/logger", () => ({ default: { info() {}, warn() {}, error() {}, debug() {} } }));
mock.module("../services/home-bootstrap", () => ({
  loadHomeBootstrap: async () => ({
    success: true,
    data: {
      feed: {
        success: true,
        data: [
          { id: "home_a", title: "Nike Air Force 1 '07", cleanTitle: null, dealPrice: decimal(6295), currency: "INR", store: "Myntra", imageUrl: "/a.webp" },
          { id: "home_b", title: "Plum Lip Balm", cleanTitle: null, dealPrice: null, currency: "INR", store: null, imageUrl: null },
        ],
        pagination: { page: 1, limit: 20, total: 2, totalPages: 1, hasMore: false },
      },
      amazonDeals: [],
      myntraDeals: [],
    },
  }),
}));
mock.module("./categories", () => ({
  loadCategoryList: async () => ({
    success: true,
    data: [{ id: "c1", name: "Fashion", slug: "fashion", icon: null, color: null, dealCount: 12 }],
  }),
}));

const { default: dealPreview } = await import("./deal-preview");
const { buildDealIndexSnapshot, forgetDealIndexSnapshot } = await import("../services/deal-indexing");
const { default: publicPages } = await import("./public-pages");
const { loadPublicDeal } = await import("../services/public-deal");

const appDocument = { headers: { "X-SaveKaro-Document": "app" } };
const dealLinks = (html: string) => new Set([...html.matchAll(/href="(\/deal\/[^"]+)"/g)].map((match) => match[1]));
const robots = (html: string) => html.match(/<meta name="robots" content="([^"]+)"/)?.[1] ?? null;
const seedOf = (html: string) => JSON.parse(html.match(/<script type="application\/json" id="deal-data">(.*?)<\/script>/s)?.[1] ?? "null");
const canonicals = (html: string) => [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((match) => match[1]);

const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);
/** The merchant-image worker's record after the store showed the product listing. */
function listingShown(deal: Row, outcome = "image-discovered") {
  const photo = outcome === "image-discovered";
  return {
    productUrl: deal.productUrl,
    originalTitle: deal.title,
    originalImage: deal.imageUrl,
    imageUrl: photo ? "https://m.media-amazon.com/images/I/listing.jpg" : null,
    listingTitle: photo ? deal.title : null,
    validUntil: photo ? new Date(Date.now() + HOUR) : null,
    outcome,
  };
}
function checked(deal: Row, outcome: string) {
  return { productUrl: deal.productUrl, originalTitle: deal.title, originalImage: deal.imageUrl,
    imageUrl: null, listingTitle: null, validUntil: null, outcome };
}
function withCheck(deal: Row, check: (deal: Row) => Record<string, unknown>) {
  deal.merchantImage = check(deal);
  return deal;
}
function tracked(dealId: string, prices: number[], firstDaysAgo: number) {
  prices.forEach((price, index) => historyRows.push({ dealId, price, createdAt: ago((firstDaysAgo - index * 5) * DAY) }));
}

beforeEach(() => {
  forgetDealIndexSnapshot();
  snapshotBuilds = 0;
  failLookup = false;
  templates = defaultTemplates();
  historyRows = [];
  dealRows = [
    row("good"),
    row("duplicate", { createdAt: ago(3 * HOUR) }),
    row("thin", { title: "@137 🔥", description: "https://amzn.to/4vRWlqk", productUrl: "https://www.amazon.in/dp/B08ZDCRNZM" }),
    row("old_unchecked", { createdAt: ago(45 * DAY), productUrl: "https://www.amazon.in/dp/B0STALE000" }),
    withCheck(row("verified_90", { createdAt: ago(90 * DAY), productUrl: "https://www.amazon.in/dp/B0VERIFY90" }), listingShown),
    withCheck(row("verified_180", { createdAt: ago(180 * DAY), productUrl: "https://www.amazon.in/dp/B0VERIF180" }), listingShown),
    withCheck(row("verified_365", { createdAt: ago(365 * DAY), productUrl: "https://www.amazon.in/dp/B0VERIF365" }), listingShown),
    withCheck(row("verified_no_photo", { createdAt: ago(120 * DAY), imageUrl: null, productUrl: "https://www.amazon.in/dp/B0NOPHOTO0" }),
      (deal) => listingShown(deal, "gallery-image-unavailable")),
    row("tracked_old", { createdAt: ago(200 * DAY), productUrl: "https://www.amazon.in/dp/B0TRACKED0" }),
    row("expired", { expiresAt: ago(HOUR), productUrl: "https://www.amazon.in/dp/B0EXPIRED0" }),
    row("expired_tracked", { expiresAt: ago(HOUR), createdAt: ago(300 * DAY), productUrl: "https://www.amazon.in/dp/B0EXPTRACK" }),
    withCheck(row("blocked_recent", { createdAt: ago(5 * DAY), productUrl: "https://www.amazon.in/dp/B0BLOCKED1" }),
      (deal) => checked(deal, "merchant-blocked")),
    withCheck(row("blocked_old", { createdAt: ago(90 * DAY), productUrl: "https://www.amazon.in/dp/B0BLOCKED2" }),
      (deal) => checked(deal, "merchant-blocked")),
    withCheck(row("gone_recent", { createdAt: ago(5 * DAY), productUrl: "https://www.amazon.in/dp/B0GONE0001" }),
      (deal) => checked(deal, "listing-unavailable")),
    row("reddit", { store: null, productUrl: "https://www.reddit.com/r/deals/comments/abc/" }),
    row("fake", { status: "FAKE", productUrl: "https://www.amazon.in/dp/B0FAKE0000" }),
  ];
  dealRows[1].productUrl = dealRows[0].productUrl;
  tracked("tracked_old", [1999, 1799, 1899, 1699], 200);
  tracked("expired_tracked", [999, 899, 949], 300);
});

describe("homepage document", () => {
  test("puts the first feed deals in the initial HTML as links, with the same data for React", async () => {
    const response = await publicPages.request("/");
    const html = await response.text();
    expect(response.status).toBe(200);
    expect([...dealLinks(html)]).toEqual(["/deal/home_a", "/deal/home_b"]);
    expect(html).not.toContain(renderHomeFeedSkeleton());
    const seed = JSON.parse(html.match(/<script type="application\/json" id="home-bootstrap-data">(.*?)<\/script>/)![1]);
    expect(seed.query).toEqual({ region: "INDIA", sortBy: "newest", limit: 20 });
    expect(seed.response.data.feed.data.map((deal: Row) => deal.id)).toEqual(["home_a", "home_b"]);
    expect(response.headers.get("cache-control")).toContain("public");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("tracking parameters keep the links; an unknown category serves the plain page", async () => {
    expect(dealLinks(await (await publicPages.request("/?utm_source=newsletter")).text()).size).toBe(2);
    const filtered = await (await publicPages.request("/?category=gone")).text();
    expect(dealLinks(filtered).size).toBe(0);
    expect(filtered).toContain(renderHomeFeedSkeleton());
  });

  test("category links shared before categories had pages move to them", async () => {
    const response = await publicPages.request("/?category=fashion&utm_source=whatsapp");
    expect(response.status).toBe(301);
    expect(response.headers.get("location")).toBe("/category/fashion?utm_source=whatsapp");
  });

  test("a template without the placeholder fails over instead of serving a broken page", async () => {
    templates["_home.html"] = "<html><body></body></html>";
    const response = await publicPages.request("/");
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
  });
});

describe("categories document", () => {
  test("lists category links in the initial HTML", async () => {
    const html = await (await publicPages.request("/categories")).text();
    expect(html).toContain('href="/category/fashion"');
    expect(html).toContain("12 deals");
    expect(html).toContain('id="public-categories-data"');
    expect(html).not.toContain(renderCategorySkeleton());
  });
});

const EXPECTED = {
  good: { indexed: true, reason: "recent" },
  // Same product as "good", posted an hour earlier.
  duplicate: { indexed: false, reason: "duplicate" },
  thin: { indexed: false, reason: "thin-title" },
  old_unchecked: { indexed: false, reason: "unverified" },
  verified_90: { indexed: true, reason: "verified-listing" },
  verified_180: { indexed: true, reason: "verified-listing" },
  verified_365: { indexed: true, reason: "verified-listing" },
  verified_no_photo: { indexed: true, reason: "verified-listing" },
  tracked_old: { indexed: true, reason: "price-history" },
  expired: { indexed: false, reason: "expired" },
  expired_tracked: { indexed: true, reason: "price-history" },
  blocked_recent: { indexed: true, reason: "recent" },
  blocked_old: { indexed: false, reason: "unverified" },
  gone_recent: { indexed: false, reason: "listing-unavailable" },
  reddit: { indexed: false, reason: "no-merchant" },
} as const;

describe("deal documents", () => {
  test("an indexable deal returns meaningful HTML with one canonical and valid JSON-LD", async () => {
    const response = await dealPreview.request("/deal/good", appDocument);
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(robots(html)).toBeNull();
    expect(canonicals(html)).toEqual(["https://savekaro.online/deal/good"]);
    expect(html).toContain("<title>Livpure Zencool Personal Air Cooler 48L at Amazon | SaveKaro</title>");
    expect(html).toContain("<h1");
    expect(html).toContain("₹5,799");
    expect(html).toContain('rel="nofollow sponsored noopener noreferrer"');
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)![1]);
    expect(schema["@type"]).toBe("WebPage");
    expect(schema.url).toBe("https://savekaro.online/deal/good");
    expect(schema.datePublished).toBe((dealRows[0].createdAt as Date).toISOString());
    // SaveKaro does not sell the product, so no Offer, price or availability claims.
    expect(schema).not.toHaveProperty("offers");
    expect(JSON.stringify(schema)).not.toMatch(/availability|InStock|OutOfStock|aggregateRating|review/i);
    expect(response.headers.get("x-savekaro-index")).toBe("recent");
  });

  test("every deal page states the policy's decision, and every one is a real 200 page", async () => {
    for (const [id, expected] of Object.entries(EXPECTED)) {
      const response = await dealPreview.request(`/deal/${id}`, appDocument);
      const html = await response.text();
      expect(response.status, id).toBe(200);
      expect(response.headers.get("x-savekaro-index"), id).toBe(expected.reason);
      expect(robots(html), id).toBe(expected.indexed ? null : "noindex, follow");
      expect(canonicals(html), id).toEqual([`https://savekaro.online/deal/${id}`]);
      expect(html.includes("application/ld+json"), id).toBe(expected.indexed);
      expect(html, id).toContain("<h1");
      // The app reads its decision from this data, so it cannot contradict the document.
      expect(seedOf(html).deal.searchIndexable, id).toBe(expected.indexed);
    }
  });

  test("a verified deal without any photo is still indexed", async () => {
    const html = await (await dealPreview.request("/deal/verified_no_photo", appDocument)).text();
    expect(robots(html)).toBeNull();
    expect(html).toContain("og-image.webp");
  });

  test("a page's last change includes its newest recorded price", async () => {
    const html = await (await dealPreview.request("/deal/tracked_old", appDocument)).text();
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/)![1]);
    const newest = Math.max(...historyRows.filter((entry) => entry.dealId === "tracked_old").map((entry) => entry.createdAt.getTime()));
    expect(schema.dateModified).toBe(new Date(newest).toISOString());
  });

  test("missing deals are 404 and fake deals are 410, never an empty 200 shell", async () => {
    const missing = await dealPreview.request("/deal/nope", appDocument);
    expect(missing.status).toBe(404);
    const missingHtml = await missing.text();
    expect(missingHtml).toContain("Deal not found");
    expect(canonicals(missingHtml)).toEqual([]);
    for (const id of ["%3Cscript%3E", "a".repeat(300), "..%2F..%2Fetc"]) {
      expect((await dealPreview.request(`/deal/${id}`, appDocument)).status, id).toBe(404);
    }
    const removed = await dealPreview.request("/deal/fake", appDocument);
    expect(removed.status).toBe(410);
    expect(robots(await removed.text())).toContain("noindex");
  });

  test("the embedded deal is exactly what the API returns to a signed-out visitor", async () => {
    for (const id of ["good", "verified_90", "thin", "expired"]) {
      const seed = seedOf(await (await dealPreview.request(`/deal/${id}`, appDocument)).text());
      const publicDeal = JSON.parse(JSON.stringify(await loadPublicDeal(id)));
      expect(seed.id).toBe(id);
      expect(seed.deal).toEqual({ ...publicDeal, userUpvote: null, userSaved: false });
      expect(seed.deal).not.toHaveProperty("merchantImage");
      expect(Math.abs(Date.now() - seed.loadedAt)).toBeLessThan(5_000);
    }
  });

  test("stored text cannot leave the embedded data", async () => {
    const description = '</script><script>alert(1)</script><!-- <script> \u2028 & "quoted"';
    dealRows[0].description = description;
    const html = await (await dealPreview.request("/deal/good", appDocument)).text();
    expect(html).not.toContain("<script>alert");
    expect(html).not.toContain("<!-- <script>");
    expect(seedOf(html).deal.description).toBe(description);
  });

  test("missing and removed deals embed nothing, and a missing template is a temporary 503", async () => {
    for (const id of ["nope", "fake"]) {
      expect(await (await dealPreview.request(`/deal/${id}`, appDocument)).text(), id).not.toContain("deal-data");
    }
    templates = {};
    for (const id of ["good", "nope", "fake"]) {
      expect((await dealPreview.request(`/deal/${id}`, appDocument)).status, id).toBe(503);
    }
  });

  test("a database failure is a temporary 503", async () => {
    failLookup = true;
    const response = await dealPreview.request("/deal/good", appDocument);
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
  });
});

async function sitemapLocations() {
  const xml = await (await dealPreview.request("/sitemap-deals.xml")).text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
}

describe("duplicate deals", () => {
  test("the newest current deal represents a product; tracking links are the same product", async () => {
    dealRows.push(row("repost", {
      createdAt: ago(HOUR),
      productUrl: `${dealRows[0].productUrl}?tag=someone-21&utm_source=reddit`,
    }));
    const reasons = Object.fromEntries(await Promise.all(["repost", "good", "duplicate"].map(async (id) =>
      [id, (await dealPreview.request(`/deal/${id}`, appDocument)).headers.get("x-savekaro-index")])));
    expect(reasons).toEqual({ repost: "recent", good: "duplicate", duplicate: "duplicate" });
    expect(await sitemapLocations()).toContain("https://savekaro.online/deal/repost");
  });

  test("a current offer represents a product before a newer finished one", async () => {
    dealRows.push(row("expired_repost", {
      createdAt: ago(10 * DAY),
      expiresAt: ago(HOUR),
      productUrl: dealRows.find((deal) => deal.id === "tracked_old")!.productUrl,
    }));
    tracked("expired_repost", [1499, 1399, 1449], 10);
    const reason = async (id: string) => (await dealPreview.request(`/deal/${id}`, appDocument)).headers.get("x-savekaro-index");
    expect(await reason("tracked_old")).toBe("price-history");
    expect(await reason("expired_repost")).toBe("duplicate");
  });

  test("the same product in another region is a separate page", async () => {
    dealRows.push(row("canada", { region: "CANADA", productUrl: dealRows[0].productUrl }));
    expect((await dealPreview.request("/deal/canada", appDocument)).headers.get("x-savekaro-index")).toBe("recent");
  });
});

describe("deal sitemap", () => {
  test("lists only indexable deals, once per product, with absolute URLs and lastmod", async () => {
    const response = await dealPreview.request("/sitemap-deals.xml");
    const xml = await response.text();
    expect(response.headers.get("content-type")).toContain("application/xml");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    const ids = (await sitemapLocations()).map((url) => url.replace("https://savekaro.online/deal/", "")).sort();
    const indexed = Object.entries(EXPECTED).filter(([, expected]) => expected.indexed).map(([id]) => id).sort();
    expect(ids).toEqual(indexed);
    expect(ids).not.toContain("duplicate");
    expect((xml.match(/<lastmod>\d{4}-\d{2}-\d{2}T[^<]+Z<\/lastmod>/g) || []).length).toBe(ids.length);
  });

  test("the snapshot counts every deal under exactly one reason", async () => {
    const snapshot = await buildDealIndexSnapshot();
    expect(snapshot.evaluated).toBe(dealRows.length);
    const expected: Record<string, number> = { removed: 1 };
    for (const { reason } of Object.values(EXPECTED)) expected[reason] = (expected[reason] ?? 0) + 1;
    expect(snapshot.reasons).toEqual(expected);
    expect(Object.values(snapshot.reasons).reduce((sum, value) => sum + (value ?? 0), 0)).toBe(dealRows.length);
  });

  test("pages reuse the snapshot; only the sitemap rebuilds it, and only when it is three hours old", async () => {
    for (const id of ["good", "duplicate", "verified_90", "tracked_old"]) await dealPreview.request(`/deal/${id}`, appDocument);
    await dealPreview.request("/sitemap-deals.xml");
    expect(snapshotBuilds).toBe(1);
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 2 * HOUR;
      await dealPreview.request("/sitemap-deals.xml");
      await dealPreview.request("/deal/good", appDocument);
      expect(snapshotBuilds).toBe(1);
      Date.now = () => realNow() + 3 * HOUR + 60_000;
      await dealPreview.request("/deal/good", appDocument);
      expect(snapshotBuilds).toBe(1);
      await dealPreview.request("/sitemap-deals.xml");
      expect(snapshotBuilds).toBe(2);
    } finally {
      Date.now = realNow;
    }
  });

  test("an expired deal's lastmod is its last real change, not the time of the request", async () => {
    const xml = await (await dealPreview.request("/sitemap-deals.xml")).text();
    const lastmod = xml.match(/deal\/expired_tracked<\/loc><lastmod>([^<]+)</)![1];
    expect(Date.parse(lastmod)).toBeLessThan(Date.now() - 200 * DAY);
  });
});
