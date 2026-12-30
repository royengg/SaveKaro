// Opens built deal pages in a real browser while their API and scripts misbehave.
// Needs frontend/dist (bun run build:web) and SAVEKARO_CHROME_BIN. Everything it serves is fake.
import { afterAll, beforeAll, beforeEach, expect, mock, setDefaultTimeout, test } from "bun:test";
import { existsSync } from "node:fs";
import { join, normalize } from "node:path";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright-core";

setDefaultTimeout(60_000);
const dist = join(import.meta.dir, "../../../frontend/dist");
const MINUTE = 60_000;

const deal = (id: string, title: string, overrides: Record<string, unknown> = {}) => ({
  id, title, cleanTitle: null, brand: null, titleProcessedAt: null,
  description: "Tall </script><script>window.__injected = true</script> tank <!-- for medium rooms",
  originalPrice: "9990", dealPrice: "5799", discountPercent: 42,
  productUrl: `https://www.amazon.in/dp/B0${id.toUpperCase().padEnd(8, "0").slice(0, 8)}`,
  imageUrl: null, merchantImage: null, store: "Amazon", source: "REDDIT", region: "INDIA", currency: "INR",
  redditPostId: id, redditScore: 5, clickCount: 0, upvoteCount: 3, downvoteCount: 0, status: "ACTIVE",
  isActive: true, expiresAt: null, createdAt: new Date(Date.now() - 60 * MINUTE), updatedAt: new Date(),
  commentCount: 0, submittedById: null, submittedBy: null,
  category: { id: "c1", name: "Home", slug: "home", icon: null, color: null },
  ...overrides,
});
const rows = [
  deal("cooler", "Livpure Zencool Air Cooler 48L"),
  deal("fryer", "Philips Air Fryer HD9200"),
  // Kept out of search by the quality policy, but a normal page for shoppers.
  deal("thin", "@137 🔥"),
];

mock.module("../lib/prisma", () => ({
  default: {
    deal: {
      findUnique: async ({ where }: { where: { id: string } }) => rows.find((row) => row.id === where.id) ?? null,
      findMany: async () => rows,
      count: async () => 0,
    },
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

type ApiAnswer = number | "drop" | "hang";
/** How the deal API answers, first to last; the last entry repeats. */
let apiAnswers: ApiAnswer[] = [200];
let apiHeaders: Record<string, string> = {};
let dealRequests: string[] = [];
let editDocument = (html: string) => html;
let assetDelay: (path: string) => number | "fail" = () => 0;

let server: ReturnType<typeof Bun.serve>;
let browser: Browser;
let base = "";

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
  apiAnswers = [200];
  apiHeaders = {};
  dealRequests = [];
  editDocument = (html) => html;
  assetDelay = () => 0;
});

async function handle(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname.startsWith("/deal/")) {
    const { default: documents } = await import("./deal-preview");
    const response = await documents.request(pathname, { headers: { "X-SaveKaro-Document": "app" } });
    return new Response(editDocument(await response.text()), response);
  }
  if (pathname === "/api/deals/home") {
    const { toPublicDeal } = await import("../services/public-deal");
    const list = rows.map((row) => {
      const { searchIndexable: _decision, ...listed } = toPublicDeal(row as never, false, { categoryPath: null, storePath: null });
      return listed;
    });
    return Response.json({ success: true, data: {
      feed: { success: true, data: list, pagination: { page: 1, limit: 20, total: list.length, totalPages: 1, hasMore: false } },
      amazonDeals: [], myntraDeals: [],
    } });
  }
  if (pathname === "/api/auth/refresh") {
    return Response.json({ success: true, data: { accessToken: "test-token", expiresIn: 900,
      user: { id: "u1", email: "shopper@example.test", name: "Shopper", avatarUrl: null } } });
  }
  const id = pathname.match(/^\/api\/deals\/([^/]+)$/)?.[1];
  if (id) {
    const answer = apiAnswers[Math.min(dealRequests.length, apiAnswers.length - 1)];
    const signedIn = request.headers.has("Authorization");
    dealRequests.push(signedIn ? `${id} signed-in` : id);
    if (answer === "hang") return new Promise(() => {});
    if (answer !== 200) return Response.json({ success: false, error: "Deal not found" }, { status: Number(answer), headers: apiHeaders });
    const { loadPublicDeal } = await import("../services/public-deal");
    return Response.json({ success: true, data: { ...await loadPublicDeal(id), userUpvote: null, userSaved: signedIn } });
  }
  if (pathname.startsWith("/api/")) return Response.json({ success: true, data: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } });

  const wait = assetDelay(pathname);
  if (wait === "fail") return new Response("", { status: 503 });
  if (wait) await Bun.sleep(wait);
  const file = join(dist, normalize(pathname === "/" ? "/_spa.html" : pathname));
  return existsSync(file) ? new Response(Bun.file(file)) : new Response("", { status: 404 });
}

/** Opens a page and records every heading and title it ever shows, frame by frame. */
async function open(path: string, options: BrowserContextOptions & { signedIn?: boolean } = {}) {
  const { signedIn = false, ...contextOptions } = options;
  const context = await browser.newContext(contextOptions);
  await context.route((url) => url.origin !== base, (route) => route.abort());
  await context.route(/\/api\/deals\/(?!home)[^/?]+$/, (route) => {
    const answer = apiAnswers[Math.min(dealRequests.length, apiAnswers.length - 1)];
    if (answer !== "drop") return route.continue();
    dealRequests.push("dropped");
    return route.abort("connectionreset");
  });
  await context.addInitScript((session) => {
    sessionStorage.setItem("savekaro_guest_entry_dismissed", "1");
    if (session) localStorage.setItem("savekaro-auth-session", "1");
    const seen: string[] = [];
    Object.assign(window, { __seen: seen });
    const look = () => {
      const heading = document.querySelector("h1");
      const visible = heading && !heading.closest(".route-stage")?.getAnimations().length;
      const now = `${visible ? heading.textContent : heading ? "(fading)" : "(none)"} / ${document.title}`;
      if (document.body?.querySelector("#root") && seen.at(-1) !== now) seen.push(now);
      requestAnimationFrame(look);
    };
    look();
  }, signedIn);
  const page = await context.newPage();
  const response = await page.goto(base + path, { waitUntil: "commit" });
  return { page, context, status: response!.status() };
}

const ready = (page: Page) => page.waitForSelector(".deal-tools");
const seen = (page: Page) => page.evaluate(() => (window as unknown as { __seen: string[] }).__seen);
const facts = (page: Page) => page.evaluate(() => ({
  title: document.title,
  heading: document.querySelector("h1")?.textContent ?? null,
  robots: document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? null,
  canonical: [...document.querySelectorAll('link[rel="canonical"]')].map((link) => link.getAttribute("href")),
  schema: document.querySelector('script[type="application/ld+json"]')?.textContent ?? null,
  store: document.querySelector('a[href*="amazon.in"]')?.getAttribute("href") ?? null,
  price: document.body.textContent?.includes("₹5,799") ?? false,
}));
const COOLER = "Livpure Zencool Air Cooler 48L";
const COOLER_TITLE = `${COOLER} at Amazon | SaveKaro`;
/** A page restored from an old tab: its data is past the 30 seconds the app trusts without asking. */
const agedDocument = (html: string) => html.replace(/"loadedAt":\d+/, `"loadedAt":${Date.now() - 5 * MINUTE}`);
const withoutData = (html: string) => html.replace(/<script type="application\/json" id="deal-data">.*?<\/script>/s, "");

test("a direct visit shows the server's deal, then the same deal in the app, with no deal request", async () => {
  const html = await (await fetch(`${base}/deal/cooler`)).text();
  const { page, context, status } = await open("/deal/cooler");
  expect(status).toBe(200);
  await ready(page);
  await page.waitForTimeout(300);
  expect(await seen(page)).toEqual([`${COOLER} / ${COOLER_TITLE}`]);
  expect(dealRequests).toEqual([]);
  const after = await facts(page);
  expect(html).toContain(`<title>${after.title}</title>`);
  expect(after).toMatchObject({ title: COOLER_TITLE, heading: COOLER, robots: null, price: true,
    canonical: ["https://savekaro.online/deal/cooler"] });
  expect(after.store).toContain("/dp/B0COOLER");
  expect(html).toContain(after.schema!);
  expect(await page.evaluate(() => "__injected" in window)).toBe(false);
  await context.close();
});

test("a deal kept out of search is a normal page and keeps the server's noindex", async () => {
  const { page, context, status } = await open("/deal/thin");
  expect(status).toBe(200);
  await ready(page);
  expect(await facts(page)).toMatchObject({ heading: "@137 🔥", robots: "noindex, follow", price: true });
  await context.close();
});

for (const [name, answers] of Object.entries({
  "three 503s": [503, 503, 503], "500": [500], "502": [502], "504": [504], "429": [429], "dropped connections": ["drop"],
} satisfies Record<string, ApiAnswer[]>)) {
  test(`a failed background refresh (${name}) changes nothing`, async () => {
    apiAnswers = answers;
    editDocument = agedDocument;
    const { page, context } = await open("/deal/cooler");
    await ready(page);
    while (dealRequests.length < 3) await Bun.sleep(50);
    await page.waitForTimeout(700);
    expect(dealRequests).toHaveLength(3);
    expect(await seen(page)).toEqual([`${COOLER} / ${COOLER_TITLE}`]);
    expect(await facts(page)).toMatchObject({ robots: null, price: true });
    await context.close();
  });
}

test("a long Retry-After is not answered with quick retries", async () => {
  apiAnswers = [429];
  apiHeaders = { "Retry-After": "60" };
  editDocument = agedDocument;
  const { page, context } = await open("/deal/cooler");
  await ready(page);
  await page.waitForTimeout(2_500);
  expect(dealRequests).toHaveLength(1);
  expect(await seen(page)).toEqual([`${COOLER} / ${COOLER_TITLE}`]);
  await context.close();
});

test("a real 404 from the refresh still shows the not-found page", async () => {
  apiAnswers = [404];
  editDocument = agedDocument;
  const { page, context } = await open("/deal/cooler");
  await page.waitForSelector("text=Deal not found");
  await page.waitForFunction(() => document.title === "Deal not found | SaveKaro");
  expect((await facts(page)).robots).toContain("noindex");
  expect(dealRequests).toHaveLength(1);
  await context.close();
});

test("a deal that never existed is a 404 document and the not-found page", async () => {
  apiAnswers = [404];
  const { page, context, status } = await open("/deal/nothing");
  expect(status).toBe(404);
  await page.waitForSelector(".page-empty >> text=Deal not found");
  expect((await facts(page)).robots).toContain("noindex");
  await context.close();
});

test("without any deal data an outage offers a retry, never a not-found page or a new noindex", async () => {
  apiAnswers = [503, 503, 503, 200];
  editDocument = withoutData;
  const { page, context } = await open("/deal/cooler");
  await page.waitForSelector("text=This deal didn’t load");
  expect(await facts(page)).toMatchObject({ title: COOLER_TITLE, robots: null });
  expect((await seen(page)).join()).not.toContain("not found");
  await page.click('button:text("Try again")');
  await ready(page);
  expect(await facts(page)).toMatchObject({ heading: COOLER, robots: null });
  await context.close();
});

test("an API that never answers ends in a retry", async () => {
  apiAnswers = ["hang"];
  editDocument = withoutData;
  const { page, context } = await open("/deal/cooler");
  await page.waitForSelector("text=This deal didn’t load", { timeout: 30_000 });
  expect(dealRequests).toHaveLength(2);
  await context.close();
});

test("data for another deal is ignored", async () => {
  editDocument = (html) => html.replaceAll('"id":"cooler"', '"id":"fryer"');
  const { page, context } = await open("/deal/cooler");
  await ready(page);
  expect((await facts(page)).heading).toBe(COOLER);
  expect(dealRequests).toEqual(["cooler"]);
  await context.close();
});

test("slow scripts leave the server's deal in place", async () => {
  assetDelay = (path) => path.endsWith(".js") ? 1_500 : 0;
  const { page, context } = await open("/deal/cooler", { viewport: { width: 390, height: 844 }, isMobile: true });
  await page.waitForTimeout(1_000);
  expect(await page.locator(".deal-tools").count()).toBe(0);
  expect(await facts(page)).toMatchObject({ heading: COOLER, price: true });
  await ready(page);
  expect(await seen(page)).toEqual([`${COOLER} / ${COOLER_TITLE}`]);
  await context.close();
});

test("a deal page script that fails once is loaded again", async () => {
  let failures = 1;
  assetDelay = (path) => path.includes("/DealDetail-") && path.endsWith(".js") && failures-- > 0 ? "fail" : 0;
  const { page, context } = await open("/deal/cooler");
  await ready(page);
  expect(await seen(page)).toEqual([`${COOLER} / ${COOLER_TITLE}`]);
  await context.close();
});

test("without the deal page's script, or with no scripts at all, the server's deal stays", async () => {
  assetDelay = (path) => path.includes("/DealDetail-") && path.endsWith(".js") ? "fail" : 0;
  const failing = await open("/deal/cooler");
  await failing.page.waitForTimeout(2_500);
  expect(await seen(failing.page)).toEqual([`${COOLER} / ${COOLER_TITLE}`]);
  await failing.context.close();
  const plain = await open("/deal/cooler", { javaScriptEnabled: false });
  await plain.page.waitForLoadState("load");
  expect(await plain.page.locator("h1").textContent()).toBe(COOLER);
  expect(await plain.page.locator('a:text("Visit Store")').getAttribute("href")).toContain("amazon.in/dp/B0COOLER");
  await plain.context.close();
});

test("navigation scripts that fail do not take the deal down", async () => {
  assetDelay = (path) => /\/(?:BottomNav|IconRail|sonner)-/.test(path) && path.endsWith(".js") && !path.includes("sonner-C") ? "fail" : 0;
  const { page, context } = await open("/deal/cooler");
  await ready(page);
  await page.waitForTimeout(500);
  expect((await facts(page)).heading).toBe(COOLER);
  await context.close();
});

test("opening a deal from a list during an outage keeps the card's deal; back and forward work", async () => {
  const { page, context } = await open("/");
  await page.waitForSelector('a[href="/deal/cooler"]');
  apiAnswers = [503];
  await page.locator('a[href="/deal/cooler"]').first().dispatchEvent("click");
  await ready(page);
  while (dealRequests.length < 3) await Bun.sleep(50);
  await page.waitForTimeout(300);
  expect(await facts(page)).toMatchObject({ title: COOLER_TITLE, heading: COOLER, robots: null, price: true });
  apiAnswers = [200];
  await page.goBack();
  await page.locator('a[href="/deal/thin"]').first().dispatchEvent("click");
  await ready(page);
  await page.waitForFunction(() => document.querySelector('meta[name="robots"]')?.getAttribute("content") === "noindex");
  await page.goBack();
  await page.waitForSelector('a[href="/deal/fryer"]');
  await page.goForward();
  await ready(page);
  expect((await facts(page)).heading).toBe("@137 🔥");
  await context.close();
});

test("leaving a deal while it loads shows no error", async () => {
  const { page, context } = await open("/");
  await page.waitForSelector('a[href="/deal/cooler"]');
  apiAnswers = ["hang"];
  await page.locator('a[href="/deal/cooler"]').first().dispatchEvent("click");
  await ready(page);
  await page.goBack();
  await page.waitForSelector('a[href="/deal/fryer"]');
  expect((await seen(page)).join()).not.toMatch(/not found|didn’t load/);
  await context.close();
});

test("offline, an unknown deal says so and loads on reconnect", async () => {
  editDocument = withoutData;
  apiAnswers = ["drop"];
  const { page, context } = await open("/deal/cooler");
  await page.waitForFunction(() => document.querySelector(".deal-layout[role=status]"));
  await context.setOffline(true);
  await page.waitForSelector("text=You seem to be offline");
  apiAnswers = [200];
  await context.setOffline(false);
  await ready(page);
  await context.close();
});

test("a signed-in visitor sees the deal at once and their saved state when it arrives", async () => {
  const { page, context } = await open("/deal/cooler", { signedIn: true });
  await ready(page);
  while (!dealRequests.includes("cooler signed-in")) await Bun.sleep(50);
  await page.waitForSelector('.deal-tool[title="Unsave deal"]');
  expect(await seen(page)).toEqual([`${COOLER} / ${COOLER_TITLE}`]);
  await context.close();
});
