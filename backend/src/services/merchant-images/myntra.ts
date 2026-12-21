import { load } from "cheerio";
import { classifyDestination, type MerchantStore, type MerchantDestination } from "./policy.mjs";
import { publicWebsiteUrl, requestOnce } from "./public-https";
import { findStructuredProduct, sameVariant, variantParameters } from "./structured-image";
import type { MerchantImageDiscovery } from "./browser.mjs";

const productHost = "www.myntra.com";
const wrappers = new Set(["trackingv3.linkredirect.in", "linkredirect.in"]);

function productPage(url: URL) {
  if (url.hostname !== productHost && url.hostname !== "myntra.com") return null;
  const page = new URL(url);
  page.hostname = productHost;
  page.hash = "";
  const target = classifyDestination(page);
  return target.store ? target : null;
}

function embeddedPage(url: URL, parameter: string) {
  const values = url.searchParams.getAll(parameter);
  if (values.length !== 1) return null;
  const page = publicWebsiteUrl(values[0]);
  return page && productPage(page);
}

function absolute(value: string | undefined, base: URL) {
  if (!value) return null;
  try {
    return publicWebsiteUrl(new URL(value, base));
  } catch {
    return null;
  }
}

type Result = MerchantImageDiscovery & { host: string; status?: number; pageTitle?: string };
type Verify = (title: string, images: string[], store: MerchantStore) => Promise<MerchantImageDiscovery>;

export async function discoverMyntraImage(start: URL, verify: Verify, get = requestOnce): Promise<Result> {
  const budget = AbortSignal.timeout(25_000);
  let url = publicWebsiteUrl(start);
  let expected: MerchantDestination | undefined;
  let host = start.hostname === "myntra.onelink.me" ? start.hostname : productHost;
  let status: number | undefined;
  const fail = (reason: string, retryable = false): Result => ({ host, status, reason, retryable });

  for (let hop = 0; url && hop <= 4; hop++) {
    // Decode known affiliate envelopes locally. Never visit tracking or app destinations.
    if (!expected && wrappers.has(url.hostname)) {
      if (!hop || url.pathname !== "/visitretailer/2468") return fail("short-link-rejected");
      const page = embeddedPage(url, "dl");
      if (!page) return fail("invalid-product-page");
      url = page.url;
    }
    if (!expected && url.hostname === "myntra.onelink.me" && url.searchParams.has("af_web_dp")) {
      if (!/^\/[\w-]{1,64}\/?$/.test(url.pathname)) return fail("short-link-rejected");
      const page = embeddedPage(url, "af_web_dp");
      if (!page) return fail("invalid-product-page");
      url = page.url;
    }
    const product = productPage(url);
    if (product) {
      if (expected && (product.id !== expected.id || !sameVariant(variantParameters(expected.url), product.url))) {
        return fail("invalid-product-page");
      }
      expected = product;
      url = product.url;
    } else {
      if (expected || url.hostname === productHost || url.hostname === "myntra.com") {
        return fail("invalid-product-page");
      }
      const short = url.hostname === "myntr.it" && /^\/[\w-]{1,64}\/?$/.test(url.pathname);
      const oneLink = url.hostname === "myntra.onelink.me" && /^\/[\w-]{1,64}(?:\/[\w-]{1,64})?\/?$/.test(url.pathname);
      if (!short && !oneLink) return fail("short-link-rejected");
    }

    host = url.hostname;
    status = undefined;
    const response = await get(url, "GET", budget).catch(() => null);
    if (!response) return fail(product ? "product-page-unavailable" : "short-link-unavailable", true);
    status = response.status;
    if ([301, 302, 303, 307, 308].includes(status)) {
      url = absolute(response.headers.location, url);
      if (!url) return fail(product ? "invalid-product-page" : "short-link-rejected");
      continue;
    }

    const $ = load(response.body);
    const title = $("title").first().text().trim();
    // Titles can echo customer input. Only report known diagnostic labels.
    const pageTitle = /^(site maintenance|access denied|robot check|just a moment\.\.\.|captcha)$/i.test(title)
      ? title : undefined;
    const info = { host, status, pageTitle };
    if ([401, 403, 429].includes(status) || /access denied|captcha|robot check|just a moment|verify you are human/i.test(title) ||
        $('iframe[src*="captcha"], form[action*="captcha" i]').length) {
      return { ...info, reason: "merchant-access-restricted", blocked: true };
    }
    if (/maintenance/i.test(title)) return { ...info, reason: "merchant-maintenance", blocked: true };
    if (status >= 500) return fail(product ? "merchant-unavailable" : "short-link-unavailable", true);
    if (!product) return fail("short-link-unresolved");
    if (status !== 200 || /page not found|^404\b/i.test(title)) return fail("invalid-product-page");

    return { ...info, ...await extractProduct($, product, verify) };
  }
  return fail(expected ? "invalid-product-page" : "short-link-rejected");
}

async function extractProduct(
  $: ReturnType<typeof load>, product: MerchantDestination, verify: Verify,
) {
  const url = product.url;
  const references = $('link[rel="canonical"],meta[property="og:url"]').toArray();
  for (const node of references) {
    const ref = absolute($(node).attr("href") ?? $(node).attr("content"), url);
    if (!ref || productPage(ref)?.id !== product.id) return { reason: "invalid-product-page" };
  }
  const structured = findStructuredProduct($, url, product.id);
  const images = structured?.images.map((image) => image.href) ?? [];
  let name = structured?.title;
  // Require independent page identity for DOM and Open Graph fallbacks.
  if (references.length && !structured && !variantParameters(url).size) {
    const heading = $(".pdp-name").first().text().trim();
    if (heading) {
      name = [$(".pdp-title").first().text().trim(), heading].filter(Boolean).join(" ");
      for (const node of $(".image-grid-container .image-grid-image, .pdp-image-container .image-grid-image").toArray()) {
        const image = $(node);
        const background = image.attr("style")?.match(/background-image:\s*url\(['"]?([^'")]+)['"]?\)/i)?.[1];
        images.push(image.attr("src") ?? image.attr("data-src") ?? background ?? "");
      }
    }
    if ($('meta[property="og:type"]').attr("content") === "product" && $('meta[property="og:url"]').length) {
      name ||= $('meta[property="og:title"]').attr("content")?.trim();
      images.push($('meta[property="og:image"]').attr("content") ?? "");
    }
  }
  if (!name || name.length < 4) return { reason: "product-metadata-unavailable" };
  const candidates = images.flatMap((image) => {
    const asset = publicWebsiteUrl(image);
    if (!asset || !product.store.media.includes(asset.hostname) || asset.search || asset.hash || /%/.test(asset.pathname) ||
        !/^\/(?:[^/]+\/)*assets\/.*\.(?:jpe?g|png|webp|avif)$/i.test(asset.pathname) ||
        /logo|placeholder|no.?image|sprite|banner|maintenance|recommendation/i.test(asset.pathname)) return [];
    return [asset.href];
  });
  if (!candidates.length) return { reason: "gallery-image-unavailable" };
  return verify(name, [...new Set(candidates)].slice(0, 3), product.store);
}
