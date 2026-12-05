import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { classifyDealDestination, displayTitle } from "./policy.mjs";
import { discoverMerchantImage } from "../../backend/src/services/merchant-images/browser.mjs";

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

async function saveCandidate(target, deal) {
  const { capture, blocked, ...result } = await discoverMerchantImage(browser, target, deal, { screenshot: true });
  if (blocked) unavailable.add(target.store.host);
  if (!capture) return result;

  const name = `${createHash("sha256").update(capture).digest("hex").slice(0, 24)}.png`;
  await writeFile(join(output, "images", name), capture);
  return { ...result, asset: name };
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
