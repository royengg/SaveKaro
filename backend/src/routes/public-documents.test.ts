import { beforeEach, describe, expect, mock, test } from "bun:test";
import { HOME_INITIAL_DEALS_SLOT, renderHomeFeedSkeleton } from "@savekaro/content/home-feed";
import { CATEGORIES_SLOT, CATEGORY_GRID_CLASS, renderCategorySkeleton } from "@savekaro/content/categories";

const HOUR = 3_600_000;
const decimal = (value: number) => ({ toString: () => value.toFixed(2), toJSON: () => value.toFixed(2) });

type Row = Record<string, unknown> & { id: string };
let dealRows: Row[] = [];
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
    ...overrides,
  };
}

mock.module("../lib/prisma", () => ({
  default: {
    deal: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (failLookup) throw new Error("database unavailable");
        return dealRows.find((deal) => deal.id === where.id) ?? null;
      },
      findMany: async ({ where }: { where: { createdAt?: { gte: Date } } }) =>
        dealRows.filter((deal) => !where.createdAt || (deal.createdAt as Date) >= where.createdAt.gte),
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
const { default: publicPages } = await import("./public-pages");

const appDocument = { headers: { "X-SaveKaro-Document": "app" } };
const dealLinks = (html: string) => new Set([...html.matchAll(/href="(\/deal\/[^"]+)"/g)].map((match) => match[1]));
const robots = (html: string) => html.match(/<meta name="robots" content="([^"]+)"/)?.[1] ?? null;
const canonicals = (html: string) => [...html.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((match) => match[1]);

beforeEach(() => {
  failLookup = false;
  templates = defaultTemplates();
  dealRows = [
    row("good"),
    row("duplicate", { createdAt: new Date(Date.now() - 3 * HOUR) }),
    row("thin", { title: "@137 🔥", description: "https://amzn.to/4vRWlqk", productUrl: "https://www.amazon.in/dp/B08ZDCRNZM" }),
    row("stale", { createdAt: new Date(Date.now() - 45 * 24 * HOUR), productUrl: "https://www.amazon.in/dp/B0STALE000" }),
    row("expired", { expiresAt: new Date(Date.now() - HOUR), productUrl: "https://www.amazon.in/dp/B0EXPIRED0" }),
    row("reddit", { store: null, productUrl: "https://www.reddit.com/r/deals/comments/abc/" }),
    row("fake", { status: "FAKE", productUrl: "https://www.amazon.in/dp/B0FAKE0000" }),
  ];
  dealRows[1].productUrl = dealRows[0].productUrl;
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

  test("tracking parameters keep the links; a category filter serves the plain page", async () => {
    expect(dealLinks(await (await publicPages.request("/?utm_source=newsletter")).text()).size).toBe(2);
    const filtered = await (await publicPages.request("/?category=fashion")).text();
    expect(dealLinks(filtered).size).toBe(0);
    expect(filtered).toContain(renderHomeFeedSkeleton());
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
    expect(html).toContain('href="/?category=fashion"');
    expect(html).toContain("12 deals");
    expect(html).toContain('id="public-categories-data"');
    expect(html).not.toContain(renderCategorySkeleton());
  });
});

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
    expect(schema).not.toHaveProperty("offers");
    expect(response.headers.get("x-savekaro-index")).toBe("indexable");
  });

  test("thin, stale, expired and Reddit-only deals stay available with noindex", async () => {
    for (const [id, reason] of [["thin", "thin-title"], ["stale", "stale"], ["expired", "expired"], ["reddit", "no-merchant"]]) {
      const response = await dealPreview.request(`/deal/${id}`, appDocument);
      const html = await response.text();
      expect(response.status).toBe(200);
      expect(robots(html)).toBe("noindex, follow");
      expect(response.headers.get("x-savekaro-index")).toBe(reason);
      expect(html).not.toContain("application/ld+json");
      expect(html).not.toContain('content="https://amzn.to');
    }
  });

  test("missing deals are 404 and fake deals are 410, never an empty 200 shell", async () => {
    const missing = await dealPreview.request("/deal/nope", appDocument);
    expect(missing.status).toBe(404);
    const missingHtml = await missing.text();
    expect(missingHtml).toContain("Deal not found");
    expect(canonicals(missingHtml)).toEqual([]);
    const removed = await dealPreview.request("/deal/fake", appDocument);
    expect(removed.status).toBe(410);
    expect(robots(await removed.text())).toContain("noindex");
  });

  test("a database failure is a temporary 503", async () => {
    failLookup = true;
    const response = await dealPreview.request("/deal/good", appDocument);
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("30");
  });
});

describe("deal sitemap", () => {
  test("lists only indexable deals, once per product, with absolute URLs and lastmod", async () => {
    const response = await dealPreview.request("/sitemap-deals.xml");
    const xml = await response.text();
    expect(response.headers.get("content-type")).toContain("application/xml");
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(locations).toEqual(["https://savekaro.online/deal/good"]);
    expect(xml).toMatch(/<lastmod>\d{4}-\d{2}-\d{2}T[^<]+Z<\/lastmod>/);
  });
});
