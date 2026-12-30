import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const input = process.argv[2] ?? "frontend/dist";
const live = /^https?:\/\//.test(input);
const timeout = 10_000;
async function get(path, status = 200) {
  if (!live) return { text: await readFile(join(resolve(input), path), "utf8"), headers: new Headers() };
  const response = await fetch(new URL(path, input), {
    redirect: "manual", signal: AbortSignal.timeout(timeout),
  });
  assert.equal(response.status, status, path);
  return { text: await response.text(), headers: response.headers };
}

function locations({ text }, root) {
  assert.match(text, new RegExp(`<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"`));
  const urls = [...text.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]));
  assert(urls.length > 0);
  assert.equal(new Set(urls.map(url => url.href)).size, urls.length);
  return urls;
}

const [index, pages, robots] = await Promise.all([
  get("/sitemap.xml"), get("/sitemap-pages.xml"), get("/robots.txt"),
]);
const children = locations(index, "sitemapindex");
assert.deepEqual(children.map(url => url.pathname).sort(), ["/sitemap-deals.xml", "/sitemap-pages.xml"]);
const pageUrls = locations(pages, "urlset");
const origin = children[0].origin;
assert(children.every(url => url.origin === origin));
assert(robots.text.split(/\r?\n/).includes(`Sitemap: ${origin}/sitemap.xml`));
assert(pageUrls.some(url => url.pathname === "/"));
assert(pageUrls.some(url => url.pathname === "/myntra-deals"));
assert(pageUrls.some(url => url.pathname === "/guides/savekaro-vs-desidime"));

for (const url of pageUrls) {
  assert.equal(url.origin, origin);
  const path = live ? url.pathname : join(url.pathname, "index.html");
  const { text, headers } = await get(path);
  assert.equal((text.match(/<h1[\s>]/g) || []).length, 1, url.pathname);
  assert.deepEqual([...text.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(match => match[1]), [url.href]);
  assert.doesNotMatch(headers.get("X-Robots-Tag") || "", /noindex/i, url.pathname);
  assert.doesNotMatch(text, /<meta name="robots" content="[^"]*noindex/i, url.pathname);
}
if (live) {
  const dealsXml = await get("/sitemap-deals.xml");
  const entries = locations(dealsXml, "urlset");
  assert.equal((dealsXml.text.match(/<lastmod>/g) || []).length, entries.length, "every deal entry has lastmod");
  const deals = entries.filter(url => url.pathname.startsWith("/deal/"));
  const listings = entries.filter(url => !url.pathname.startsWith("/deal/"));
  // A spread of listed deal pages, newest and oldest included: each must be a real page that
  // asks to be indexed under the URL the sitemap lists.
  const sample = [...new Set(Array.from({ length: Math.min(12, deals.length) },
    (_, index) => deals[Math.round(index * (deals.length - 1) / Math.max(1, Math.min(12, deals.length) - 1))]))];
  for (const deal of sample) {
    assert.equal(deal.origin, origin);
    const { text, headers } = await get(deal.pathname);
    assert.doesNotMatch(text, /<meta name="robots" content="[^"]*noindex/i, `${deal.pathname} is listed but noindex`);
    assert.doesNotMatch(headers.get("X-Robots-Tag") || "", /noindex/i, deal.pathname);
    assert.deepEqual([...text.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(match => match[1]), [deal.href]);
    const reason = headers.get("X-SaveKaro-Index");
    if (reason) assert.match(reason, /^(verified-listing|price-history|recent)$/, deal.pathname);
  }
  // Category, store and all-deals pages: listed ones are indexable and link to deals.
  for (const listing of listings) {
    assert.match(listing.pathname, /^\/(?:deals|category\/[^/]+|store\/[^/]+)(?:\/(?:canada|world))?$/);
    const { text, headers } = await get(listing.pathname);
    assert.doesNotMatch(text, /<meta name="robots" content="[^"]*noindex/i, `${listing.pathname} is listed but noindex`);
    assert.equal(headers.get("X-SaveKaro-Index"), "listing", listing.pathname);
    assert.deepEqual([...text.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map(match => match[1]), [listing.href]);
    assert.match(text, /<a href="\/deal\/[^"]+"/, `${listing.pathname} links to deals`);
  }
  await get("/deals");
  for (const path of ["/deals/page/0", "/deals/page/9999", "/category/invalid-probe", "/store/invalid-probe"]) await get(path, 404);
  await get("/deals/page/1", 301);
  await get("/store/myntra", 301);
  await get("/deal/invalid-public-document-probe", 404);
  // The homepage and categories ship real links in the first HTML response.
  const home = (await get("/")).text;
  const homeLinks = new Set([...home.matchAll(/href="(\/deal\/[^"]+)"/g)].map(match => match[1]));
  assert(homeLinks.size > 0, "homepage initial HTML links to deals");
  assert.equal((home.match(/id="home-bootstrap-data"/g) || []).length, 1);
  assert.match((await get("/categories")).text, /href="\/category\/[^"]+"/, "categories initial HTML links to categories");
  console.log(`Verified ${pageUrls.length} public pages, ${deals.length} deal and ${listings.length} listing sitemap entries and ${homeLinks.size} homepage deal links`);
} else {
  const template = await get("/_application.html");
  assert(template.text.includes("<!-- savekaro:metadata -->") && template.text.includes('<div id="root"></div>'));
  // Deal documents show the server's deal first, then load the app and the deal page together.
  assert.doesNotMatch(template.text, /<script type="module"|<link rel="modulepreload"/);
  assert.match(template.text, /\("\/assets\/index-[^"]+\.js", \[.*"\/assets\/DealDetail-[^"]+\.js"/);
  assert.match(template.text, /<link rel="stylesheet" crossorigin href="\/assets\/DealDetail-/);
  const unavailable = (await get("/_deal-unavailable.html")).text;
  assert.match(unavailable, /<h1>/);
  assert.doesNotMatch(unavailable, /noindex/i);
  await assert.rejects(get("/.vite/manifest.json"), "the build manifest is not published");
  // The backend fills these placeholders; prerender.mjs checks their exact markup.
  assert.match((await get("/_home.html")).text, /<div id="home-initial-deals"><div class="grid /);
  assert.match((await get("/_categories.html")).text, /<div id="public-categories" class="grid /);
  for (const file of ["/_feed.html", "/_listing.html"]) {
    assert((await get(file)).text.includes("<!-- savekaro:metadata -->"), file);
  }
  console.log(`Verified ${pageUrls.length} built public documents`);
}
