import { load } from "cheerio";
import type { MerchantImageDiscovery } from "./browser.mjs";
import { publicWebsiteUrl, requestPublicWebsite, sameWebsite } from "./public-https";

type JsonObject = Record<string, unknown>;

const variants = new Set(["variant", "variantid", "variant_id", "sku", "pid", "color", "colour", "size"]);
const photoMime = /^image\/(?:jpeg|png|webp|avif|gif)(?:;|$)/i;

function object(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function typeIs(value: unknown, type: string): boolean {
  return [value].flat().some((item) => text(item).split(/[/#]/).pop() === type);
}

export function variantParameters(url: URL): Map<string, string> {
  return new Map(Array.from(url.searchParams).flatMap(([key, value]) =>
    variants.has(key.toLowerCase()) && value ? [[key.toLowerCase(), value]] : []));
}

export function sameVariant(expected: Map<string, string>, candidate: URL): boolean {
  const actual = variantParameters(candidate);
  return Array.from(expected).every(([key, value]) => actual.get(key) === value);
}

function websiteUrl(value: unknown, base: URL): URL | null {
  if (!text(value)) return null;
  try {
    return publicWebsiteUrl(new URL(text(value), base));
  } catch {
    return null;
  }
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}

export function findStructuredProduct(html: string | ReturnType<typeof load>, page: URL, myntraId?: string) {
  const $ = typeof html === "string" ? load(html) : html;
  const products: JsonObject[] = [];
  for (const script of $('script[type="application/ld+json"]').slice(0, 24).toArray()) {
    try {
      const nodes = list(JSON.parse($(script).text()));
      const documents = nodes.flatMap((node) => object(node) && Array.isArray(node["@graph"])
        ? [node, ...node["@graph"].slice(0, 100)]
        : [node]);
      for (const node of documents) {
        if (!object(node)) continue;
        for (const candidate of [node, ...list(node.mainEntity)]) {
          if (object(candidate) && typeIs(candidate["@type"], "Product")) products.push(candidate);
        }
      }
    } catch {
      // Broken metadata can coexist with a valid Product in a separate block.
    }
  }

  const titleKey = (name: string) => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const heading = titleKey($("h1").first().text());
  const wantedVariant = variantParameters(page);
  const pathname = (url: URL) => url.pathname.replace(/\/$/, "");
  const results = new Map<string, { title: string; images: URL[] }>();

  for (const product of products) {
    const title = text(product.name).replace(/\s+/g, " ").slice(0, 200);
    const offers = list(product.offers).filter(object);
    const hasOffer = offers.some((offer) => typeIs(offer["@type"], "Offer") || typeIs(offer["@type"], "AggregateOffer"));
    if (!title || (!hasOffer && !text(product.sku) && !text(product.mpn))) continue;

    const reference = [product.url, ...offers.map((offer) => offer.url)];
    if (!wantedVariant.size) reference.push(product["@id"]);
    const urls = reference.flatMap(list).map((value) => websiteUrl(value, page)).filter((url): url is URL => !!url);
    const explicitlyLinked = urls.some((url) => sameWebsite(page.hostname, url.hostname) &&
      pathname(url) === pathname(page) && sameVariant(wantedVariant, url));
    const sameHeading = !wantedVariant.size && !urls.length && products.length === 1 && heading === titleKey(title);
    if (myntraId) {
      const sku = String(product.sku ?? "");
      if (/^\d+$/.test(sku) && sku !== myntraId) continue;
      if (!explicitlyLinked && !(sameHeading && sku === myntraId)) continue;
    } else if (!explicitlyLinked && !sameHeading) continue;

    const images = list(product.image).slice(0, 8)
      .map((image) => websiteUrl(object(image) ? image.contentUrl ?? image.url : image, page))
      .filter((image): image is URL => !!image && !/(?:placeholder|no.?image|sprite|\.(?:svg|ico)$)/i.test(image.pathname));
    if (images.length) results.set(JSON.stringify([title, images[0].href]), { title, images });
  }

  return results.size === 1 ? results.values().next().value ?? null : null;
}

export async function discoverStructuredImage(page: URL, originalImage: string | null): Promise<MerchantImageDiscovery> {
  const budget = AbortSignal.timeout(30_000);
  const response = await requestPublicWebsite(page, "GET", budget);
  if (response?.status === 403 || response?.status === 429) {
    return { reason: `merchant-http-${response.status}`, blocked: true };
  }
  if (response && response.status >= 500) return { reason: "merchant-unavailable", retryable: true };
  if (!response?.body || !sameVariant(variantParameters(page), response.url)) {
    return { reason: "product-page-unavailable" };
  }

  const product = findStructuredProduct(response.body, response.url);
  if (!product) return { reason: "product-metadata-unavailable" };
  for (const image of product.images.slice(0, 3)) {
    const media = await requestPublicWebsite(image, "HEAD", budget).catch(() => null);
    const bytes = Number(media?.headers["content-length"]);
    if (!media || media.status !== 200 || !photoMime.test(media.headers["content-type"] ?? "") ||
        (Number.isFinite(bytes) && bytes < 512)) continue;

    return {
      reason: publicWebsiteUrl(originalImage)?.href === media.url.href ? "current-image-verified" : "image-discovered",
      listingTitle: product.title,
      sourceImage: media.url.href,
    };
  }
  return { reason: "gallery-image-unavailable" };
}
