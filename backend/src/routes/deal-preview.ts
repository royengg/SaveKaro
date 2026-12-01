import { Hono } from "hono";
import prisma from "../lib/prisma";
import { preferModernImageUrl } from "../lib/image";
import { stripHtml } from "../lib/sanitize";
import { cacheGetOrSet } from "../lib/cache";
import { normalizeWatchedProductUrl } from "../lib/price-alert-watch";
import logger from "../lib/logger";
import { injectAffiliateTag } from "../services/affiliate-service";

const dealPreview = new Hono();

const FRONTEND_URL = (
  process.env.FRONTEND_URL || "https://savekaro.online"
).replace(/\/$/, "");
const TEMPLATE_URL = process.env.WEB_DOCUMENT_TEMPLATE_URL || "http://frontend/_application.html";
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

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1).trimEnd()}...`;
}

function formatMoney(value: string | null, currency = "INR"): string | null {
  if (!value) {
    return null;
  }

  const amount = Number.parseFloat(value);
  if (!Number.isFinite(amount)) {
    return null;
  }

  const locale = currency === "INR" ? "en-IN" : "en-US";

  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

function buildDescription(deal: {
  description: string | null;
  store: string | null;
  discountPercent: number | null;
  dealPrice: string | null;
  currency: string;
}): string {
  const cleanedDescription = deal.description ? stripHtml(deal.description).trim() : "";
  if (cleanedDescription) {
    return truncateText(cleanedDescription, 180);
  }

  const price = formatMoney(deal.dealPrice, deal.currency);
  const fallbackParts = [
    deal.store ? `Store: ${deal.store}` : null,
    typeof deal.discountPercent === "number"
      ? `${deal.discountPercent}% off`
      : null,
    price ? `Listed price: ${price}` : null,
    "Open this deal on SaveKaro.",
  ].filter(Boolean);

  return fallbackParts.join(". ");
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
  canonicalUrl: string;
  imageUrl: string;
  noindex?: boolean;
  publishedAt?: string;
}

function renderHead(params: DealHead) {
  const title = escapeHtml(params.title);
  const pageTitle = title.includes("SaveKaro") ? title : `${title} | SaveKaro`;
  const description = escapeHtml(params.description);
  const canonicalUrl = escapeHtml(params.canonicalUrl);
  const imageUrl = escapeHtml(params.imageUrl);
  const schema = params.publishedAt && !params.noindex ? JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: params.title,
    description: params.description,
    url: params.canonicalUrl,
    datePublished: params.publishedAt,
    isPartOf: { "@type": "WebSite", "@id": `${FRONTEND_URL}/#website`, name: "SaveKaro" },
  }).replaceAll("<", "\\u003c") : null;

  return `<title>${pageTitle}</title>
    <meta name="description" content="${description}" />
    ${params.noindex ? '<meta name="robots" content="noindex" />' : ""}
    <link rel="canonical" href="${canonicalUrl}" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="SaveKaro" />
    <meta property="og:title" content="${pageTitle}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${canonicalUrl}" />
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
          <a href="${escapeHtml(params.canonicalUrl)}">Open on SaveKaro</a>
        </div>
      </article>
    </main>
  </body>
</html>`;
}

async function renderAppDocument(head: DealHead, body: string) {
  const response = await fetch(TEMPLATE_URL, {
    redirect: "error",
    signal: AbortSignal.timeout(2_500),
  });
  if (!response.ok) throw new Error(`Frontend document template returned HTTP ${response.status}`);
  const template = await response.text();
  if (!template.includes(HEAD_MARKER) || !template.includes(ROOT_MARKER)) {
    throw new Error("Frontend document template is missing its insertion points");
  }
  return template.replace(HEAD_MARKER, () => renderHead(head))
    .replace(ROOT_MARKER, () => `<div id="root">${body}</div>`);
}

const sitemapLimit = 1_000;

dealPreview.get("/sitemap-deals.xml", async (c) => {
  try {
    const sitemap = await cacheGetOrSet("deals:sitemap", 60, async () => {
      const deals = await prisma.deal.findMany({
        where: {
          isActive: true,
          status: "ACTIVE",
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
          store: { not: null },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: sitemapLimit,
        select: { id: true, productUrl: true, region: true },
      });
      const seen = new Set<string>();
      const entries: string[] = [];
      for (const deal of deals) {
        const merchantUrl = safeUrl(deal.productUrl);
        if (!merchantUrl) continue;
        const key = `${deal.region}:${normalizeWatchedProductUrl(merchantUrl) ?? merchantUrl}`;
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push(`  <url><loc>${escapeHtml(FRONTEND_URL)}/deal/${encodeURIComponent(deal.id)}</loc></url>`);
      }
      return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...entries,
        "</urlset>",
        "",
      ].join("\n");
    });
    c.header("Cache-Control", "public, max-age=60");
    return c.body(sitemap, 200, { "Content-Type": "application/xml; charset=UTF-8" });
  } catch (error) {
    logger.warn({ error }, "Could not generate the public deals sitemap");
    c.header("Cache-Control", "no-store");
    c.header("Retry-After", "30");
    return c.text("Sitemap temporarily unavailable", 503);
  }
});

dealPreview.get("/deal/:id", async (c) => {
  const id = c.req.param("id");
  const appDocument = c.req.header("X-SaveKaro-Document") === "app";
  try {
    const deal = await prisma.deal.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        cleanTitle: true,
        description: true,
        store: true,
        discountPercent: true,
        dealPrice: true,
        currency: true,
        imageUrl: true,
        productUrl: true,
        region: true,
        status: true,
        isActive: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    if (!deal) {
      const head = {
        title: "Deal not found | SaveKaro",
        description: "This deal may have been removed or the link is incorrect.",
        canonicalUrl: `${FRONTEND_URL}/deal/${encodeURIComponent(id)}`,
        imageUrl: buildImageUrl(null),
        noindex: true,
      };
      c.header("Cache-Control", "no-store");
      return c.html(
        appDocument
          ? await renderAppDocument(head, '<main class="mx-auto max-w-4xl px-4 py-5"><h1>Deal not found</h1><p>This deal may have been removed or the link is incorrect.</p><a href="/">Back to SaveKaro</a></main>')
          : renderPreviewHtml(head),
        404,
      );
    }

    const canonicalUrl = `${FRONTEND_URL}/deal/${encodeURIComponent(deal.id)}`;
    const displayTitle = stripHtml(deal.title).trim() || "SaveKaro deal";
    const title = stripHtml(deal.cleanTitle ?? "").trim() || displayTitle;
    const description = buildDescription({
      ...deal,
      dealPrice: deal.dealPrice != null ? deal.dealPrice.toString() : null,
    });
    const imageUrl = buildImageUrl(deal.imageUrl);
    const active = deal.isActive && deal.status === "ACTIVE" &&
      (!deal.expiresAt || deal.expiresAt.getTime() > Date.now());
    const publishedAt = deal.createdAt.toISOString();
    const head = { title, description, canonicalUrl, imageUrl, publishedAt, noindex: !active };

    if (appDocument) {
      const price = formatMoney(deal.dealPrice?.toString() ?? null, deal.currency);
      const merchant = safeUrl(injectAffiliateTag(deal.productUrl, deal.store, deal.region));
      const details = stripHtml(deal.description ?? "").trim();
      const date = publishedAt.slice(0, 10);
      const body = `<main class="mx-auto max-w-7xl px-4 py-5 pb-8 md:pb-10">
        <a href="/">Back to SaveKaro</a>
        <article class="mt-4 rounded-2xl border bg-card p-5 md:p-7">
          <h1 class="text-2xl font-bold md:text-3xl">${escapeHtml(displayTitle)}</h1>
          <p>${deal.store ? `${escapeHtml(deal.store)} · ` : ""}<time datetime="${date}">${date}</time></p>
          ${deal.imageUrl && imageUrl !== buildImageUrl(null) ? `<img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(displayTitle)}" class="max-h-[420px] object-contain">` : ""}
          ${price ? `<p><strong>Listed deal price ${escapeHtml(price)}</strong></p>` : "<p>Check store pricing</p>"}
          ${details ? `<p>${escapeHtml(details)}</p>` : ""}
          ${merchant ? `<a href="${escapeHtml(merchant)}" rel="nofollow sponsored noopener noreferrer">Visit Store</a>` : ""}
          <p>Confirm current pricing, availability, and coupon terms with the retailer. <a href="/affiliate-disclosure">Affiliate disclosure</a></p>
        </article>
      </main>`;
      const document = await renderAppDocument(head, body);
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
