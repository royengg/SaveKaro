import { getMerchantImageOverride, merchantImageSelect } from "../services/merchant-images/presentation";
import { Hono } from "hono";
import {
  MYNTRA_OFFERS_DATA,
  MYNTRA_OFFERS_SLOT,
  renderMyntraOffers,
  type MyntraOffer,
} from "@savekaro/content/myntra-deals";
import { cacheGetOrSet } from "../lib/cache";
import { setPublicCacheHeaders } from "../lib/http-cache";
import { preferModernImageUrl } from "../lib/image";
import logger from "../lib/logger";
import { normalizeWatchedProductUrl } from "../lib/price-alert-watch";
import prisma from "../lib/prisma";
import { successResponse } from "../lib/responses";
import { stripHtml } from "../lib/sanitize";
import { readWebTemplate } from "../lib/web-document";
import { buildStoreShowcaseWhere } from "../services/deal-query";

const publicMyntra = new Hono();
const offerLimit = 12;
const cacheSeconds = 60;
const recentOfferDays = 30;
const emptyOfferSlot = `<div id="${MYNTRA_OFFERS_SLOT}"></div>`;
const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

function myntraMerchantUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (url.hostname === "myntr.it" && /^\/[a-z\d]+\/?$/i.test(url.pathname)) return url.href;
    const isMyntra = url.hostname === "myntra.com" || url.hostname.endsWith(".myntra.com");
    // Avoid promoting arbitrary category or search links as a specific offer.
    const isProduct = /\/\d{7,}(?:\/buy)?\/?$/.test(url.pathname);
    const isSale = /^\/end-of-reason-sale\/?$/i.test(url.pathname);
    return isMyntra && (isProduct || isSale) ? url.href : null;
  } catch {
    return null;
  }
}

function publicImageUrl(value: string | null) {
  const image = preferModernImageUrl(value);
  if (image?.startsWith("/") && !image.startsWith("//") && !image.includes("\\")) return image;
  try {
    const url = new URL(image ?? "");
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function loadOffers() {
  return cacheGetOrSet("deals:public:myntra", cacheSeconds, async () => {
    const deals = await prisma.deal.findMany({
      where: {
        ...buildStoreShowcaseWhere("myntra", "INDIA"),
        OR: [{ currency: "INR" }, { dealPrice: null }],
        status: "ACTIVE",
        createdAt: { gte: new Date(Date.now() - recentOfferDays * 86_400_000) },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: offerLimit * 3,
      select: {
        id: true,
        title: true,
        cleanTitle: true,
        productUrl: true,
        imageUrl: true,
        merchantImage: { select: merchantImageSelect },
        dealPrice: true,
        createdAt: true,
      },
    });

    const seen = new Set<string>();
    const offers: MyntraOffer[] = [];
    for (const row of deals) {
      const deal = { ...row, ...getMerchantImageOverride(row, row.merchantImage) };
      const merchantUrl = myntraMerchantUrl(deal.productUrl);
      const title = stripHtml(deal.cleanTitle || deal.title).trim();
      if (!merchantUrl || !title) continue;
      const key = normalizeWatchedProductUrl(merchantUrl) ?? merchantUrl;
      if (seen.has(key)) continue;
      seen.add(key);
      const price = deal.dealPrice?.toNumber();
      offers.push({
        id: deal.id,
        title,
        price: price !== undefined && Number.isFinite(price) && price > 0 ? inr.format(price) : null,
        merchantUrl,
        imageUrl: publicImageUrl(deal.imageUrl),
        postedAt: deal.createdAt.toISOString(),
      });
      if (offers.length === offerLimit) break;
    }
    return { offers, loadedAt: Date.now() };
  });
}

publicMyntra.get("/api/deals/myntra-public", async (c) => {
  try {
    const { offers } = await loadOffers();
    setPublicCacheHeaders(c, { maxAge: cacheSeconds });
    return c.json(successResponse(offers));
  } catch (error) {
    logger.warn({ error }, "Could not load public Myntra offers");
    c.header("Cache-Control", "no-store");
    return c.json({ success: false, error: "Myntra deals are temporarily unavailable" }, 503);
  }
});

publicMyntra.get("/myntra-deals", async (c) => {
  try {
    const [template, data] = await Promise.all([
      readWebTemplate("_myntra-deals.html"),
      loadOffers(),
    ]);
    if (!template.includes(emptyOfferSlot) || !template.includes("</body>")) {
      throw new Error("The Myntra document template is missing an insertion point");
    }

    const offersHtml = renderMyntraOffers(data.offers);
    const seed = JSON.stringify(data).replaceAll("<", "\\u003c");
    const html = template
      .replace(emptyOfferSlot, () => `<div id="${MYNTRA_OFFERS_SLOT}">${offersHtml}</div>`)
      .replace("</body>", () => `<script type="application/json" id="${MYNTRA_OFFERS_DATA}">${seed}</script></body>`);
    setPublicCacheHeaders(c, { maxAge: cacheSeconds });
    return c.html(html);
  } catch (error) {
    logger.warn({ error }, "Could not render the public Myntra deals page");
    c.header("Cache-Control", "no-store");
    c.header("Retry-After", "30");
    return c.text("Myntra deals are temporarily unavailable", 503);
  }
});

export default publicMyntra;
