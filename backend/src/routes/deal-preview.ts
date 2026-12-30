import { getMerchantImageOverride } from "../services/merchant-images/presentation";
import { decideDealIndexing, getSitemapSnapshot } from "../services/deal-indexing";
import { findPublicDealRow, toPublicDeal, type PublicDealRow } from "../services/public-deal";
import { Hono, type Context } from "hono";
import { preferModernImageUrl } from "../lib/image";
import { stripHtml } from "../lib/sanitize";
import { embedJson } from "../lib/embed-json";
import { readWebTemplate } from "../lib/web-document";
import logger from "../lib/logger";
import { injectAffiliateTag } from "../services/affiliate-service";
import {
  dealDisplayTitle,
  dealMetaDescription,
  dealPageTitle,
  formatDealPrice,
} from "@savekaro/content/deal-seo";
import { DEAL_DATA, type DealSeed } from "@savekaro/content/deal-seed";

const dealPreview = new Hono();

const FRONTEND_URL = (
  process.env.FRONTEND_URL || "https://savekaro.online"
).replace(/\/$/, "");
const HEAD_MARKER = "<!-- savekaro:metadata -->";
const ROOT_MARKER = '<div id="root"></div>';

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildImageUrl(imageUrl: string | null): string {
  const preferredImageUrl = preferModernImageUrl(imageUrl);
  return safeUrl(preferredImageUrl, FRONTEND_URL) ?? `${FRONTEND_URL}/og-image.webp`;
}

function safeUrl(value: string | null, base?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

interface DealHead {
  title: string;
  description: string;
  canonicalUrl?: string;
  imageUrl: string;
  noindex?: boolean;
  publishedAt?: string;
  modifiedAt?: string;
}

function renderHead(params: DealHead) {
  const title = escapeHtml(params.title);
  const pageTitle = title.includes("SaveKaro") ? title : `${title} | SaveKaro`;
  const description = escapeHtml(params.description);
  const canonicalUrl = params.canonicalUrl ? escapeHtml(params.canonicalUrl) : null;
  const imageUrl = escapeHtml(params.imageUrl);
  // A deal page describes a third-party offer, so it is marked up as a web page published by
  // SaveKaro rather than as a Product or Offer that SaveKaro sells.
  const schema = params.publishedAt && params.canonicalUrl && !params.noindex ? JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": params.canonicalUrl,
    name: params.title,
    description: params.description,
    url: params.canonicalUrl,
    datePublished: params.publishedAt,
    ...(params.modifiedAt ? { dateModified: params.modifiedAt } : {}),
    primaryImageOfPage: { "@type": "ImageObject", url: params.imageUrl },
    isPartOf: { "@type": "WebSite", "@id": `${FRONTEND_URL}/#website`, name: "SaveKaro" },
    publisher: { "@id": `${FRONTEND_URL}/#organization` },
  }).replaceAll("<", "\\u003c") : null;

  return `<title>${pageTitle}</title>
    <meta name="description" content="${description}" />
    ${params.noindex ? '<meta name="robots" content="noindex, follow" />' : ""}
    ${canonicalUrl ? `<link rel="canonical" href="${canonicalUrl}" />` : ""}
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="SaveKaro" />
    <meta property="og:title" content="${pageTitle}" />
    <meta property="og:description" content="${description}" />
    ${canonicalUrl ? `<meta property="og:url" content="${canonicalUrl}" />` : ""}
    <meta property="og:image" content="${imageUrl}" />
    <meta property="og:image:alt" content="${title}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${pageTitle}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${imageUrl}" />
    ${schema ? `<script type="application/ld+json" data-page-schema="${canonicalUrl}">${schema}</script>` : ""}`;
}

function renderPreviewHtml(params: DealHead) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    ${renderHead(params)}
    <style>
      body {
        margin: 0;
        font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        background: #f7f7f8;
        color: #111111;
      }

      .wrap {
        display: grid;
        min-height: 100vh;
        place-items: center;
        padding: 24px;
      }

      .card {
        width: min(560px, 100%);
        overflow: hidden;
        border: 1px solid rgba(17, 17, 17, 0.08);
        border-radius: 24px;
        background: #ffffff;
        box-shadow: 0 24px 80px -40px rgba(15, 23, 42, 0.28);
      }

      .media {
        aspect-ratio: 1.91 / 1;
        background: linear-gradient(180deg, #fff6f8 0%, #ffffff 100%);
      }

      .media img {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: contain;
      }

      .content {
        padding: 20px 20px 22px;
      }

      .eyebrow {
        margin: 0 0 8px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: rgba(17, 17, 17, 0.56);
      }

      h1 {
        margin: 0;
        font-size: 28px;
        line-height: 1.08;
        letter-spacing: -0.03em;
      }

      p {
        margin: 12px 0 0;
        font-size: 15px;
        line-height: 1.55;
        color: rgba(17, 17, 17, 0.72);
      }

      a {
        display: inline-flex;
        margin-top: 16px;
        align-items: center;
        justify-content: center;
        min-height: 44px;
        padding: 0 18px;
        border-radius: 999px;
        background: #e60023;
        color: #ffffff;
        font-size: 14px;
        font-weight: 700;
        text-decoration: none;
      }
    </style>
  </head>
  <body>
    <main class="wrap">
      <article class="card">
        <div class="media">
          <img src="${escapeHtml(params.imageUrl)}" alt="${escapeHtml(params.title)}" />
        </div>
        <div class="content">
          <p class="eyebrow">SaveKaro Deal</p>
          <h1>${escapeHtml(params.title)}</h1>
          <p>${escapeHtml(params.description)}</p>
          ${params.canonicalUrl ? `<a href="${escapeHtml(params.canonicalUrl)}">Open on SaveKaro</a>` : ""}
        </div>
      </article>
    </main>
  </body>
</html>`;
}

async function renderAppDocument(pendingTemplate: Promise<string>, head: DealHead, body: string, seed = "") {
  const template = await pendingTemplate;
  if (!template.includes(HEAD_MARKER) || !template.includes(ROOT_MARKER)) {
    throw new Error("Frontend document template is missing its insertion points");
  }
  return template.replace(HEAD_MARKER, () => renderHead(head))
    .replace(ROOT_MARKER, () => `<div id="root">${body}</div>${seed}`);
}

/** Stored fields with the verified merchant photo and listing name applied, as the API shows them. */
function presentDeal(row: PublicDealRow) {
  const deal = { ...row, ...getMerchantImageOverride(row, row.merchantImage) };
  return {
    ...deal,
    dealPrice: deal.dealPrice?.toString() ?? null,
    originalPrice: deal.originalPrice?.toString() ?? null,
  };
}

dealPreview.get("/sitemap-deals.xml", async (c) => {
  try {
    // The same snapshot decides which deal pages are duplicates, so a listed page is never noindex.
    const snapshot = await getSitemapSnapshot();
    if (!snapshot) throw new Error("The deal search index is unavailable");
    const sitemap = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...snapshot.entries.map((entry) =>
        `  <url><loc>${escapeHtml(FRONTEND_URL)}/deal/${encodeURIComponent(entry.id)}</loc><lastmod>${entry.lastmod}</lastmod></url>`),
      "</urlset>",
      "",
    ].join("\n");
    c.header("Cache-Control", "public, max-age=300");
    return c.body(sitemap, 200, { "Content-Type": "application/xml; charset=UTF-8" });
  } catch (error) {
    logger.warn({ error }, "Could not generate the public deals sitemap");
    c.header("Cache-Control", "no-store");
    c.header("Retry-After", "30");
    return c.text("Sitemap temporarily unavailable", 503);
  }
});

async function respondMissing(c: Context, template: Promise<string> | null, status: 404 | 410) {
  const removed = status === 410;
  const message = removed
    ? "This deal was removed from SaveKaro."
    : "This deal may have been removed or the link is incorrect.";
  const head = {
    title: removed ? "Deal removed | SaveKaro" : "Deal not found | SaveKaro",
    description: message,
    imageUrl: buildImageUrl(null),
    noindex: true,
  };
  c.header("Cache-Control", removed ? "public, max-age=300" : "no-store");
  return c.html(
    template
      ? await renderAppDocument(template, head, `<main class="mx-auto max-w-4xl px-4 py-5"><h1>${removed ? "Deal removed" : "Deal not found"}</h1><p>${message}</p><a href="/">Back to SaveKaro</a></main>`)
      : renderPreviewHtml(head),
    status,
  );
}

dealPreview.get("/deal/:id", async (c) => {
  const id = c.req.param("id");
  const appDocument = c.req.header("X-SaveKaro-Document") === "app";
  // Read the template while the database works; its failure is handled where it is awaited.
  const template = appDocument ? readWebTemplate() : null;
  template?.catch(() => {});
  try {
    const loadedAt = Date.now();
    const row = await findPublicDealRow(id);
    if (!row) return await respondMissing(c, template, 404);
    // Deals moderators marked as fake are gone for good; keep the record, answer 410.
    if (row.status === "FAKE") return await respondMissing(c, template, 410);

    const deal = presentDeal(row);
    const canonicalUrl = `${FRONTEND_URL}/deal/${encodeURIComponent(deal.id)}`;
    const displayTitle = stripHtml(deal.title).trim() || dealDisplayTitle(deal);
    const description = dealMetaDescription(deal);
    const imageUrl = buildImageUrl(deal.imageUrl);
    const indexing = await decideDealIndexing(row);
    const publishedAt = row.createdAt.toISOString();
    const head = {
      title: dealPageTitle(deal),
      description,
      canonicalUrl,
      imageUrl,
      publishedAt,
      modifiedAt: indexing.lastModified.toISOString(),
      noindex: !indexing.indexable,
    };
    c.header("X-SaveKaro-Index", indexing.reason);

    if (template) {
      const currency = deal.currency || "INR";
      const price = formatDealPrice(deal.dealPrice, currency);
      const original = formatDealPrice(deal.originalPrice, currency);
      const showOriginal = price && original && Number(deal.originalPrice) > Number(deal.dealPrice);
      const merchant = safeUrl(injectAffiliateTag(deal.productUrl, deal.store, deal.region));
      const details = stripHtml(deal.description ?? "").trim();
      const date = publishedAt.slice(0, 10);
      const discount = typeof deal.discountPercent === "number" && deal.discountPercent > 0 && deal.discountPercent < 100
        ? ` <span>${deal.discountPercent}% off</span>`
        : "";
      const photo = deal.imageUrl && imageUrl !== buildImageUrl(null);
      // The app's own deal page classes, so little moves when React takes over. The photo box has
      // a fixed size, so the text below it does not jump when the photo arrives.
      const body = `<div class="app-layout"><div class="app-layout-content"><div class="page-shell"><main class="page-main" data-width="wide">
        <a href="/">Back to SaveKaro</a>
        <article class="deal-layout">
          <div class="deal-media page-panel"${photo ? "" : ' data-empty=""'}>${photo ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(displayTitle)}" fetchpriority="high">` : ""}</div>
          <section class="deal-summary page-panel p-5 md:p-6">
            <p class="text-sm text-muted-foreground">${deal.store ? `${escapeHtml(deal.store)} · ` : ""}<time datetime="${date}">${date}</time></p>
            <h1 class="mt-4 text-[1.375rem] font-semibold leading-[1.25] tracking-[-0.025em] text-pretty [overflow-wrap:anywhere] md:text-2xl md:leading-[1.25]">${escapeHtml(displayTitle)}</h1>
            ${price ? `<p class="mt-4"><strong>Listed deal price ${escapeHtml(price)}</strong>${showOriginal ? ` <del>${escapeHtml(original)}</del>` : ""}${discount}</p>` : '<p class="mt-4">Check store pricing</p>'}
            ${merchant ? `<a href="${escapeHtml(merchant)}" rel="nofollow sponsored noopener noreferrer" class="deal-action mt-5 w-full">Visit Store</a>` : ""}
            <p class="mt-3 text-xs text-muted-foreground">Confirm current pricing, availability, and coupon terms with the retailer. <a href="/affiliate-disclosure">Affiliate disclosure</a></p>
          </section>
          ${details ? `<section class="page-panel p-5 md:p-6"><p class="max-w-[68ch] text-[0.9375rem] leading-[1.65] text-foreground/80 [overflow-wrap:anywhere]">${escapeHtml(details)}</p></section>` : ""}
        </article>
      </main></div></div></div>`;
      const seed: DealSeed = {
        id: row.id,
        deal: { ...toPublicDeal(row, indexing.indexable), userUpvote: null, userSaved: false },
        loadedAt,
      };
      const document = await renderAppDocument(template, head, body, embedJson(DEAL_DATA, seed));
      c.header("Cache-Control", "public, max-age=60");
      return c.html(document);
    }

    c.header("Cache-Control", "public, max-age=300, s-maxage=300, stale-while-revalidate=300, stale-if-error=1800");
    return c.html(renderPreviewHtml(head));
  } catch (error) {
    logger.warn({ error }, "Could not render a public deal document");
    c.header("Cache-Control", "no-store");
    c.header("Retry-After", "30");
    return c.text("Deal temporarily unavailable", 503);
  }
});

export default dealPreview;
