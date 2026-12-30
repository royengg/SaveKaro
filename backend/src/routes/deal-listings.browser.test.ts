// Opens the built listing pages in a real browser, with and without JavaScript.
// Needs frontend/dist (bun run build:web) and SAVEKARO_CHROME_BIN. Everything it serves is fake.
import { afterAll, beforeAll, beforeEach, expect, mock, setDefaultTimeout, test } from "bun:test";
import { existsSync } from "node:fs";
import { join, normalize } from "node:path";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";

setDefaultTimeout(60_000);
const dist = join(import.meta.dir, "../../../frontend/dist");
const HOUR = 3_600_000;

const categories = [["fashion", "Fashion"], ["gaming", "Gaming"]]
  .map(([slug, name]) => ({ id: `c_${slug}`, name, slug, icon: null, color: null, dealCount: 40 }));
const rows = Array.from({ length: 80 }, (_, index) => {
  const category = categories[index % 2];
  const id = `deal${String(index).padStart(2, "0")}`;
  return {
    id, title: `Puma ${category.name} item number ${id}`, cleanTitle: null, brand: null, titleProcessedAt: null, description: null,
    originalPrice: "999", dealPrice: "499", discountPercent: 50, productUrl: `https://www.amazon.in/dp/B0${id.toUpperCase()}00`,
    imageUrl: null, merchantImage: null, store: "Amazon", storeKey: "amazon", source: "REDDIT", region: "INDIA", currency: "INR",
    redditPostId: id, redditScore: 0, clickCount: 0, upvoteCount: 0, downvoteCount: 0, commentCount: 0, status: "ACTIVE",
    isActive: true, expiresAt: null, createdAt: new Date(Date.now() - (index + 1) * HOUR), updatedAt: new Date(),
    submittedById: null, submittedBy: null, categoryId: category.id, category,
  };
});

mock.module("../lib/prisma", () => ({
  default: {
    deal: {
      findUnique: async ({ where }: any) => rows.find((row) => row.id === where.id) ?? null,
      findMany: async ({ where, skip = 0, take = rows.length }: any) => {
        const ids = where.OR && new Set(where.OR.flatMap((part: any) => part.id.in));
        return rows.filter((row) => (!ids || ids.has(row.id)) &&
          (!where.category || row.category.slug === where.category.slug) &&
          (!where.region || row.region === where.region)).slice(skip, skip + take);
      },
      count: async () => 0,
    },
    category: { findMany: async () => categories.map((category) => ({ ...category, _count: { deals: 40 } })) },
    priceHistory: {
      aggregate: async () => ({ _count: { _all: 0 }, _min: { price: null }, _max: { price: null, createdAt: null } }),
      groupBy: async () => [],
    },
  },
}));
mock.module("../lib/cache", () => ({
  cacheGet: async () => null,
  cacheSet: async () => {},
  cacheGetOrSet: async (_key: string, _ttl: number, load: () => Promise<unknown>) => load(),
}));
mock.module("../lib/logger", () => ({ default: { info() {}, warn() {}, error() {}, debug() {} } }));

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;
let base = "";
let apiRequests: string[] = [];
let failScript: RegExp | null = null;

beforeAll(async () => {
  server = Bun.serve({ port: 0, hostname: "127.0.0.1", idleTimeout: 60, fetch: handle });
  base = `http://127.0.0.1:${server.port}`;
  process.env.WEB_DOCUMENT_TEMPLATE_URL = `${base}/_application.html`;
  browser = await chromium.launch({
    executablePath: process.env.SAVEKARO_CHROME_BIN?.includes("/")
      ? process.env.SAVEKARO_CHROME_BIN
      : Bun.which(process.env.SAVEKARO_CHROME_BIN || "google-chrome") ?? undefined,
    args: ["--no-sandbox"],
  });
});
afterAll(async () => {
  await browser?.close();
  await server?.stop(true);
});
beforeEach(() => {
  apiRequests = [];
  failScript = null;
});

async function handle(request: Request): Promise<Response> {
  const { pathname, search } = new URL(request.url);
  const path = pathname + search;
  if (pathname.startsWith("/api/")) apiRequests.push(path);
  if (/^\/(deals|category|store)(\/|$)/.test(pathname) || pathname === "/api/deals/listing") {
    const { default: listings } = await import("./deal-listings");
    const response = await listings.request(path);
    return response.status === 404 && !pathname.startsWith("/api/")
      ? new Response(Bun.file(join(dist, "404.html")), { status: 404 })
      : response;
  }
  if (pathname.startsWith("/deal/")) {
    const { default: documents } = await import("./deal-preview");
    return documents.request(path, { headers: { "X-SaveKaro-Document": "app" } });
  }
  if (pathname === "/" || pathname === "/categories") {
    const { default: pages } = await import("./public-pages");
    return pages.request(path);
  }
  if (pathname === "/api/categories") return Response.json({ success: true, data: categories });
  if (pathname === "/api/deals") {
    const { loadDealList } = await import("../services/deal-list");
    const { dealQuerySchema } = await import("../schemas");
    return Response.json(await loadDealList(dealQuerySchema.parse(Object.fromEntries(new URL(request.url).searchParams))));
  }
  if (pathname === "/api/deals/home") {
    const { loadHomeBootstrap } = await import("../services/home-bootstrap");
    return Response.json(await loadHomeBootstrap({ page: 1, limit: 20, sortBy: "newest", region: "INDIA" }));
  }
  const id = pathname.match(/^\/api\/deals\/([^/]+)$/)?.[1];
  if (id) {
    const { loadPublicDeal } = await import("../services/public-deal");
    return Response.json({ success: true, data: await loadPublicDeal(id) });
  }
  if (pathname.startsWith("/api/")) return Response.json({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  if (failScript?.test(pathname)) return new Response("", { status: 503 });
  const file = join(dist, normalize(pathname));
  return existsSync(file) ? new Response(Bun.file(file)) : new Response("", { status: 404 });
}

async function open(path: string, options: BrowserContextOptions & { region?: string } = {}) {
  const { region, ...contextOptions } = options;
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...contextOptions });
  await context.route((url) => url.origin !== base, (route) => route.abort());
  await context.addInitScript((region) => {
    sessionStorage.setItem("savekaro_guest_entry_dismissed", "1");
    localStorage.setItem("savekaro-analytics-consent", "denied");
    if (region) localStorage.setItem("deal-filters", JSON.stringify({ state: { region }, version: 0 }));
    const headings: string[] = [];
    Object.assign(window, { __headings: headings });
    const look = () => {
      const heading = document.querySelector("h1")?.textContent ?? (document.querySelector("#root") ? "blank" : null);
      if (heading && heading !== headings.at(-1)) headings.push(heading);
      requestAnimationFrame(look);
    };
    look();
  }, region);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const response = await page.goto(base + path);
  return { page, response, errors, context };
}
const at = (page: Page) => new URL(page.url()).pathname;
const meta = (page: Page) => page.evaluate(() => ({
  title: document.title,
  canonical: [...document.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]')].map((link) => new URL(link.href).pathname),
  robots: document.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content ?? null,
}));
/** The address changes before React has rendered the new page and its metadata. */
const settled = (page: Page, path: string) => page.waitForFunction((path) =>
  document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href === `https://savekaro.online${path}`, path);
const cards = (page: Page) => page.locator("article.deal-card");
const firstDeal = (page: Page) => page.locator('a[href^="/deal/"]').first().getAttribute("href");

test("without JavaScript, links lead from the homepage through later pages to a deal", async () => {
  const { page, context } = await open("/", { javaScriptEnabled: false });
  await page.getByRole("link", { name: "All deals", exact: true }).click();
  expect(at(page)).toBe("/deals");
  await page.getByRole("navigation", { name: "More pages of deals" }).getByRole("link", { name: "2", exact: true }).click();
  expect(at(page)).toBe("/deals/page/2");
  await page.locator('h3 a[href^="/deal/"]').first().click();
  expect(at(page)).toBe("/deal/deal30");
  await page.getByRole("link", { name: "Fashion", exact: true }).click();
  expect(at(page)).toBe("/category/fashion");
  await page.locator(".listing-pages").getByRole("link", { name: "2", exact: true }).click();
  expect(at(page)).toBe("/category/fashion/page/2");
  await context.close();
});

test("the app takes over a listing without a blank step or another request", async () => {
  const { page, errors, context } = await open("/deals/page/2");
  await cards(page).first().waitFor();
  expect(await firstDeal(page)).toBe("/deal/deal30");
  expect(await cards(page).count()).toBe(30);
  expect(await page.evaluate(() => (window as any).__headings)).toEqual(["Latest deals in India"]);
  expect(apiRequests.filter((path) => path.startsWith("/api/deals/listing"))).toEqual([]);
  expect(await meta(page)).toEqual({ title: "Latest deals in India, page 2 | SaveKaro", canonical: ["/deals/page/2"], robots: null });

  // Later pages load in place, and Back returns.
  await page.locator(".listing-pages").getByRole("link", { name: "3", exact: true }).click();
  await page.waitForURL("**/deals/page/3");
  await page.locator('article a[href="/deal/deal60"]').first().waitFor();
  await settled(page, "/deals/page/3");
  expect((await meta(page)).robots).toBeNull();
  await page.goBack();
  await page.locator('article a[href="/deal/deal30"]').first().waitFor();
  expect(errors).toEqual([]);
  await context.close();
});

test("a listing whose script never loads keeps the server's deals and links", async () => {
  failScript = /DealListing-/;
  const { page, context } = await open("/deals");
  await page.waitForTimeout(2_000);
  expect(await page.locator('h3 a[href^="/deal/"]').count()).toBe(30);
  expect(await page.locator(".listing-pages a").count()).toBe(3);
  await context.close();
});

test("a category page is the filtered homepage feed, from the data in the HTML", async () => {
  const { page, errors, context } = await open("/category/fashion");
  await cards(page).first().waitFor();
  expect(await page.evaluate(() => (window as any).__headings)).toEqual(["Fashion deals in India"]);
  expect(apiRequests.some((path) => path.includes("category=fashion") && !/[?&]page=[2-9]/.test(path))).toBe(false);
  // Infinite scrolling still loads the rest of the category.
  await page.mouse.wheel(0, 6_000);
  await page.waitForFunction(() => document.querySelectorAll("article.deal-card, .deal-card[aria-hidden]").length > 20);
  expect(apiRequests.some((path) => path.startsWith("/api/deals?page=2") && path.includes("category=fashion"))).toBe(true);
  expect(errors).toEqual([]);
  await context.close();
});

test("changing the category moves to its address without a history entry, and All returns home", async () => {
  const { page, errors, context } = await open("/categories");
  await page.locator('a.category-tile[href="/category/fashion"]').click();
  await page.waitForURL("**/category/fashion");
  await cards(page).first().waitFor();
  const headings: string[] = await page.evaluate(() => (window as any).__headings);
  expect(headings.slice(headings.lastIndexOf("Browse Categories"))).toEqual(["Browse Categories", "Fashion deals in India"]);
  await page.getByRole("button", { name: "Gaming" }).click();
  await page.waitForURL("**/category/gaming");
  await page.locator('article a[href="/deal/deal01"]').first().waitFor();
  await settled(page, "/category/gaming");
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.waitForURL(`${base}/`);
  await page.locator('article a[href="/deal/deal00"]').first().waitFor();
  await settled(page, "/");
  expect((await meta(page)).robots).toBeNull();
  await page.goBack();
  await page.waitForURL("**/categories");
  // The filter does not follow the visitor out of the category.
  await page.goForward();
  await page.waitForURL(`${base}/`);
  await page.locator('article a[href="/deal/deal00"]').first().waitFor();
  expect(errors).toEqual([]);
  await context.close();
});

test("sorting a category keeps its address and hides links that ignore the sort", async () => {
  const { page, context } = await open("/category/fashion");
  await cards(page).first().waitFor();
  expect(await page.locator(".listing-pages").count()).toBe(1);
  await page.getByRole("button", { name: "Trending stores" }).click();
  await page.waitForFunction(() => !document.querySelector(".listing-pages"));
  expect(at(page)).toBe("/category/fashion");
  expect(apiRequests.some((path) => path.includes("category=fashion") && path.includes("sortBy=popular"))).toBe(true);
  await context.close();
});

test("a visitor's saved region still decides their feed", async () => {
  const { page, context } = await open("/category/fashion", { region: "CANADA" });
  await page.waitForTimeout(1_500);
  expect(apiRequests.some((path) => path.includes("category=fashion") && path.includes("region=CANADA"))).toBe(true);
  expect(await page.locator(".listing-pages").count()).toBe(0);
  await context.close();
});

test("old category links still open the category", async () => {
  const { page, context } = await open("/?category=gaming&utm_source=whatsapp");
  expect(new URL(page.url()).search).toBe("?utm_source=whatsapp");
  expect(at(page)).toBe("/category/gaming");
  await context.close();
});

test("unknown listings are 404 pages in the app too", async () => {
  for (const path of ["/deals/page/9", "/deals/nope", "/category/nope", "/store/nope"]) {
    const { page, response, context } = await open(path);
    expect(response!.status(), path).toBe(404);
    await page.getByRole("heading", { name: "Page not found" }).waitFor();
    expect((await meta(page)).robots, path).toContain("noindex");
    await context.close();
  }
});

test("a deal's store and category labels are links", async () => {
  const { page, context } = await open("/deals");
  await cards(page).first().waitFor();
  await page.goto(`${base}/deal/deal01`);
  await page.locator('a.page-chip[href="/store/amazon"]').waitFor();
  await page.locator('a.page-chip[href="/category/gaming"]').click();
  await page.waitForURL("**/category/gaming");
  await cards(page).first().waitFor();
  await context.close();
});
