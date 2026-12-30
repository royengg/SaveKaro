// Crawls a running local production build the way a search engine without JavaScript would, and
// reports which sitemap deals its links reach.
//
//   bun run audit:links http://127.0.0.1:8080 [--out report.json] [--assert]
//
// It requests every page it finds, so it refuses any host but this machine.
import { writeFile } from "node:fs/promises";

const args = process.argv.slice(2);
const option = (name) => { const index = args.indexOf(name); return index < 0 ? null : args.splice(index, 2)[1]; };
const out = option("--out");
const assertTargets = args.includes("--assert");
const base = new URL(args.find((arg) => !arg.startsWith("--")) ?? "http://127.0.0.1:8080");
if (!["127.0.0.1", "localhost", "[::1]"].includes(base.hostname)) {
  throw new Error("The link audit only crawls a build running on this machine.");
}
const CONCURRENCY = 8;
const MAX_PAGES = 100_000;
const MAX_REDIRECTS = 5;

async function get(path) {
  const response = await fetch(new URL(path, base), { redirect: "manual", signal: AbortSignal.timeout(30_000) });
  return { status: response.status, headers: response.headers, text: await response.text() };
}

const decode = (value) => value.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#39;", "'")
  .replaceAll("&lt;", "<").replaceAll("&gt;", ">");
const locations = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => new URL(decode(match[1])));

async function readSitemap() {
  const index = await get("/sitemap.xml");
  if (index.status !== 200) throw new Error(`/sitemap.xml answered ${index.status}`);
  const files = locations(index.text);
  const lists = await Promise.all(files.map(async (file) => {
    const { status, text } = await get(file.pathname);
    if (status !== 200) throw new Error(`${file.pathname} answered ${status}`);
    return locations(text);
  }));
  return { site: files[0].origin, paths: new Set(lists.flat().map((url) => url.pathname)) };
}

const { site, paths: listed } = await readSitemap();

/** Same-origin links a visitor can see: real anchors, not scripts, comments or hidden subtrees. */
function links(html, from) {
  const markup = html.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1>/gi, "");
  const found = new Set();
  for (const [tag] of markup.matchAll(/<a\s[^>]*>/gi)) {
    const href = tag.match(/\shref="([^"]*)"/i)?.[1];
    if (!href || /\srel="[^"]*nofollow/i.test(tag)) continue;
    let url;
    try { url = new URL(decode(href), new URL(from, site)); } catch { continue; }
    if (url.origin === site) found.add(`${url.pathname}${url.search}`);
  }
  return found;
}

function kindOf(path) {
  if (path.startsWith("/deal/")) return "deal";
  if (/\/page\/\d+$/.test(path)) return "pagination";
  if (/^\/deals(\/|$)/.test(path)) return "deals";
  if (path.startsWith("/category/")) return "category";
  if (path.startsWith("/store/")) return "store";
  return "page";
}

const pages = new Map([["/", { depth: 0, from: null, inlinks: 0 }]]);
const problems = { broken: [], redirects: [], canonical: [], noindexInSitemap: [], missingFromSitemap: [] };
const canonicals = new Map();
const noindex = {};

async function visit(path) {
  const page = pages.get(path);
  let response = await get(path);
  page.status = response.status;
  const hops = [];
  while (response.status >= 300 && response.status < 400 && hops.length < MAX_REDIRECTS) {
    const next = new URL(response.headers.get("location"), new URL(path, base));
    hops.push(`${next.pathname}${next.search}`);
    response = await get(hops.at(-1));
  }
  if (hops.length) problems.redirects.push({ path, from: page.from, hops, status: response.status });
  if (response.status >= 400) {
    problems.broken.push({ path, from: page.from, status: response.status });
    return [];
  }
  if (hops.length) return [hops.at(-1)];

  const robots = `${response.headers.get("x-robots-tag") ?? ""} ${response.text.match(/<meta name="robots" content="([^"]*)"/i)?.[1] ?? ""}`;
  page.noindex = /noindex/i.test(robots);
  if (page.noindex) {
    const reason = response.headers.get("x-savekaro-index") ?? "none";
    noindex[reason] = (noindex[reason] ?? 0) + 1;
    if (listed.has(path)) problems.noindexInSitemap.push({ path, reason });
  }
  const found = [...response.text.matchAll(/<link rel="canonical" href="([^"]+)"/g)].map((match) => decode(match[1]));
  if (found.length !== 1 || found[0] !== `${site}${path}`) {
    // One page under two addresses, or a page that names another as the original.
    problems.canonical.push({ path, canonical: found });
  }
  for (const canonical of found) canonicals.set(canonical, [...(canonicals.get(canonical) ?? []), path]);
  if (!page.noindex && kindOf(path) !== "pagination" && !listed.has(path)) problems.missingFromSitemap.push(path);
  return links(response.text, path);
}

for (let level = ["/"]; level.length;) {
  const next = [];
  const queue = [...level];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      for (const target of await visit(path)) {
        const known = pages.get(target);
        if (known) { known.inlinks += 1; continue; }
        if (pages.size >= MAX_PAGES) throw new Error(`More than ${MAX_PAGES} pages: this looks like a crawl trap`);
        pages.set(target, { depth: pages.get(path).depth + 1, from: path, inlinks: 1 });
        next.push(target);
      }
    }
  }));
  level = next;
}

const reached = (path) => (pages.get(path)?.status === 200 ? pages.get(path) : null);
const deals = [...listed].filter((path) => kindOf(path) === "deal");
const depths = {};
const orphans = [];
for (const path of deals) {
  const page = reached(path);
  if (page) depths[page.depth] = (depths[page.depth] ?? 0) + 1;
  else orphans.push(path);
}
const byDepth = deals.flatMap((path) => reached(path)?.depth ?? []).sort((left, right) => left - right);
const crawled = {};
for (const [path, page] of pages) if (page.status === 200) crawled[kindOf(path)] = (crawled[kindOf(path)] ?? 0) + 1;

const report = {
  generatedAt: new Date().toISOString(),
  sitemap: { urls: listed.size, deals: deals.length },
  crawled,
  deals: {
    reachable: deals.length - orphans.length,
    reachablePercent: deals.length ? Number((100 * (deals.length - orphans.length) / deals.length).toFixed(1)) : 0,
    orphaned: orphans.length,
    depth: { median: byDepth[Math.floor(byDepth.length / 2)] ?? null, max: byDepth.at(-1) ?? null, counts: depths },
    medianInlinks: deals.map((path) => pages.get(path)?.inlinks ?? 0).sort((left, right) => left - right)[Math.floor(deals.length / 2)] ?? 0,
  },
  orphanedPages: [...listed].filter((path) => kindOf(path) !== "deal" && !reached(path)),
  noindexPagesByReason: noindex,
  duplicateCanonicals: [...canonicals].filter(([, paths]) => paths.length > 1).map(([canonical, paths]) => ({ canonical, paths })),
  problems,
  orphans,
};
if (out) await writeFile(out, `${JSON.stringify(report, null, 2)}\n`);

const chains = problems.redirects.filter(({ hops }) => hops.length > 1);
console.log([
  `Sitemap deals:            ${deals.length}`,
  `Reachable through links:  ${report.deals.reachable} (${report.deals.reachablePercent}%)`,
  `Orphaned deals:           ${orphans.length}`,
  `Deal depth:               median ${report.deals.depth.median}, deepest ${report.deals.depth.max} ${JSON.stringify(depths)}`,
  `Links to a typical deal:  ${report.deals.medianInlinks}`,
  `Pages crawled:            ${JSON.stringify(crawled)}`,
  `Noindex pages, by reason: ${JSON.stringify(noindex)}`,
  `Listed pages not linked:  ${report.orphanedPages.length}`,
  `Broken links:             ${problems.broken.length}`,
  `Links that redirect:      ${problems.redirects.length} (${chains.length} chains)`,
  `Canonical problems:       ${problems.canonical.length}, shared by two pages: ${report.duplicateCanonicals.length}`,
  `Noindex in the sitemap:   ${problems.noindexInSitemap.length}`,
  `Indexable, not listed:    ${problems.missingFromSitemap.length}`,
].join("\n"));

if (assertTargets) {
  const failures = [
    [deals.length === 0, "the sitemap lists no deals"],
    [orphans.length > 0, `${orphans.length} orphaned deals`],
    [report.deals.depth.max > 5, `a deal is ${report.deals.depth.max} links from the homepage`],
    [report.orphanedPages.length > 0, `listed pages without links: ${report.orphanedPages.join(", ")}`],
    [problems.broken.length > 0, `${problems.broken.length} broken links`],
    [chains.length > 0, `${chains.length} redirect chains`],
    [problems.canonical.length > 0, `${problems.canonical.length} canonical problems`],
    [report.duplicateCanonicals.length > 0, `${report.duplicateCanonicals.length} duplicate destinations`],
    [problems.noindexInSitemap.length > 0, `${problems.noindexInSitemap.length} noindex pages in the sitemap`],
  ].filter(([failed]) => failed).map(([, message]) => message);
  if (failures.length) {
    console.error(`\nFailed:\n- ${failures.join("\n- ")}`);
    process.exitCode = 1;
  }
}
