import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { classifyDealDestination, classifyDestination, displayTitle, publicHttps } from "./policy.mjs";

const { values } = parseArgs({
  options: {
    api: { type: "string", default: "http://127.0.0.1:3146" },
    region: { type: "string", default: "INDIA" },
    count: { type: "string", default: "12" },
    deal: { type: "string", multiple: true },
    output: { type: "string", default: ".preview/capture" },
  },
});
const api = new URL(values.api);
if (!["127.0.0.1", "localhost"].includes(api.hostname)) {
  throw new Error("The experiment reads deals from a local SaveKaro API.");
}
const maxDeals = 100;
const count = Number(values.count);
const requestedIds = [...new Set(values.deal || [])];
if (!Number.isInteger(count) || count < 1 || count > maxDeals) {
  throw new Error(`Use a capture count from 1 to ${maxDeals}.`);
}
if (requestedIds.some((id) => !/^[a-z0-9]+$/i.test(id)) || requestedIds.length > maxDeals) {
  throw new Error(`Provide at most ${maxDeals} valid deal IDs.`);
}

async function getData(path) {
  const response = await fetch(new URL(path, api), {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`SaveKaro API returned HTTP ${response.status}`);
  const body = await response.json();
  if (!body.success) throw new Error("SaveKaro API did not return deal data");
  return body.data;
}

async function loadDeals() {
  if (requestedIds.length) {
    const batchSize = 6;
    const deals = [];
    for (let offset = 0; offset < requestedIds.length; offset += batchSize) {
      const batch = requestedIds.slice(offset, offset + batchSize);
      deals.push(...await Promise.all(batch.map((id) => getData(`/api/deals/${id}`))));
    }
    return deals;
  }
  const query = new URLSearchParams({ region: values.region, limit: String(count) });
  return getData(`/api/deals?${query}`);
}

const output = resolve(values.output);
await mkdir(join(output, "images"), { recursive: true });
const deals = await loadDeals();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ["--no-zygote"],
});
const rows = [];
const results = new Map();
const unavailable = new Set();

async function fulfillWithoutRedirects(route) {
  try {
    const response = await route.fetch({ maxRedirects: 0, timeout: 6500 });
    if (response.status() >= 300 && response.status() < 400) {
      await route.abort();
    } else {
      await route.fulfill({ response });
    }
  } catch {
    await route.abort().catch(() => {});
  }
}

async function saveCandidate(target, deal) {
  const { store, url, id } = target;
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
    acceptDownloads: false,
    locale: deal.region === "INDIA" ? "en-IN" : "en-CA",
  });

  try {
    const page = await context.newPage();
    const allowed = new Set([store.host, ...store.media]);
    let requests = 0;
    await context.route("**/*", async (route) => {
      const request = route.request();
      const targetUrl = publicHttps(request.url());
      const isNavigation = request.isNavigationRequest();
      if (!targetUrl || !allowed.has(targetUrl.hostname) || request.method() !== "GET" ||
          ++requests > 120 ||
          (isNavigation && classifyDestination(targetUrl)?.id !== id) ||
          !["document", "image", "stylesheet", "script"].includes(request.resourceType())) {
        await route.abort();
        return;
      }
      await fulfillWithoutRedirects(route);
    });

    const response = await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 14_000 });
    if ([403, 429].includes(response?.status())) {
      unavailable.add(store.host);
      return { reason: `merchant-http-${response.status()}` };
    }
    if (!response?.ok() || classifyDestination(page.url()).id !== id) {
      return { reason: "listing-unavailable" };
    }

    const heading = page.locator(store.title).first();
    const listingTitle = (await heading.textContent({ timeout: 2800 }).catch(() => "") || "")
      .replace(/\s+/g, " ").trim();
    if (listingTitle.length < 8 ||
        /access denied|site maintenance|robot check|just a moment|sign in|captcha|page not found/i.test(listingTitle)) {
      const pageTitle = await page.title();
      if (/access denied|site maintenance|robot check|just a moment|captcha|^amazon\.in$/i.test(pageTitle)) {
        unavailable.add(store.host);
      }
      return { reason: "product-heading-unavailable" };
    }

    // Accept the tagged, single product image or the retailer's product gallery.
    const images = await page.evaluate((gallery) => {
      const nodes = [];
      for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          const data = JSON.parse(script.textContent);
          nodes.push(...(Array.isArray(data) ? data : data["@graph"] || [data]));
        } catch { /* Ignore unrelated or malformed metadata. */ }
      }
      const products = nodes.filter((item) => [item?.["@type"]].flat().includes("Product"));
      const productImages = products.length === 1 ? [products[0].image].flat() : [];
      const galleryImages = [...document.querySelectorAll(gallery || "h1 ~ [itemprop=image]")];
      const sources = [
        ...productImages.map((image) => typeof image === "string" ? image : image?.url || image?.contentUrl),
        ...galleryImages.slice(0, 24).flatMap((image) => [
          image.getAttribute("data-old-hires"),
          image.currentSrc,
          image.getAttribute("src"),
          getComputedStyle(image).backgroundImage.match(/^url\("(.*)"\)$/)?.[1],
        ]),
      ];
      return [...new Set(sources.filter(Boolean).map((source) => {
        try { return new URL(source, location.href).href; } catch { return ""; }
      }))];
    }, store.gallery);

    // Capture just the verified merchant asset in a clean Playwright frame.
    const frame = await context.newPage();
    let selectedImageUrl;
    await frame.route("**/*", async (route) => {
      const request = route.request();
      // This frame can load only the current gallery candidate, independently of the listing's resource budget.
      if (request.resourceType() !== "image" || request.method() !== "GET" || request.url() !== selectedImageUrl) {
        await route.abort();
        return;
      }
      await fulfillWithoutRedirects(route);
    });
    await frame.setContent('<style>body{margin:0}img{display:block;max-width:1080px;max-height:1080px;object-fit:contain}</style><img>');
    for (const asset of images.slice(0, 8)) {
      const imageUrl = publicHttps(asset);
      if (!imageUrl || !allowed.has(imageUrl.hostname) ||
          /(?:logo|placeholder|spinner|no.?image|sprite|payment|\.(?:svg|gif)$)/i.test(imageUrl.pathname)) continue;
      selectedImageUrl = imageUrl.href;
      const image = frame.locator("img");
      const dimensions = await image.evaluate(async (element, source) => {
        element.src = source;
        try {
          await Promise.race([
            element.decode(),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Image timeout")), 4000)),
          ]);
          return { width: element.naturalWidth, height: element.naturalHeight };
        } catch {
          return null;
        }
      }, imageUrl.href);
      if (!dimensions || Math.min(dimensions.width, dimensions.height) < 240 ||
          Math.max(dimensions.width, dimensions.height) / Math.min(dimensions.width, dimensions.height) > 3) continue;

      if (publicHttps(deal.imageUrl)?.href === imageUrl.href) {
        return { listingTitle, sourceImage: imageUrl.href, dimensions, reason: "current-image-verified" };
      }
      const screenshot = await image.screenshot({ omitBackground: true, timeout: 4500 });
      const name = `${createHash("sha256").update(screenshot).digest("hex").slice(0, 24)}.png`;
      await writeFile(join(output, "images", name), screenshot);
      return { listingTitle, asset: name, sourceImage: imageUrl.href, dimensions, reason: "captured" };
    }
    return { reason: "gallery-image-unavailable" };
  } catch (error) {
    return { reason: error.name === "TimeoutError" ? "timeout" : "capture-unavailable" };
  } finally {
    await context.close();
  }
}

try {
  for (const deal of deals) {
    const snapshot = {
      id: deal.id, title: deal.title, cleanTitle: deal.cleanTitle ?? null, imageUrl: deal.imageUrl ?? null,
      productUrl: deal.productUrl, region: deal.region, category: deal.category?.name ?? null, dealPrice: deal.dealPrice, currency: deal.currency,
    };
    const target = classifyDealDestination(deal);
    let capture = { reason: target.reason };
    let attempted = false;
    if (target.store) {
      const key = JSON.stringify([target.url.origin, target.url.pathname, target.url.search, snapshot.imageUrl]);
      if (!results.has(key)) {
        attempted = !unavailable.has(target.store.host);
        const result = attempted
          ? await saveCandidate(target, deal)
          : { reason: "merchant-unavailable-in-batch" };
        results.set(key, result);
      }
      capture = results.get(key);
    }
    const row = { ...snapshot, ...capture, merchant: target.store?.name ?? null, attempted };
    if (row.asset) row.displayTitle = displayTitle(deal, row.listingTitle);
    rows.push(row);
    console.log(row.id, row.reason, row.displayTitle || row.title);
  }
  const pending = join(output, `manifest-${process.pid}.tmp`);
  await writeFile(pending, JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 2));
  await rename(pending, join(output, "manifest.json"));
} finally {
  await browser.close();
}
