import { classifyDestination, publicHttps } from "./policy.mjs";

async function fulfillWithoutRedirects(route, requirePhoto = false) {
  try {
    const response = await route.fetch({ maxRedirects: 0, timeout: 6500 });
    const invalidPhoto = requirePhoto && (response.status() !== 200 ||
      !/^image\/(?:jpeg|png|webp|avif)(?:;|$)/i.test(response.headers()["content-type"] ?? ""));
    if (invalidPhoto || (response.status() >= 300 && response.status() < 400)) {
      await route.abort();
    } else {
      await route.fulfill({ response });
    }
  } catch {
    await route.abort().catch(() => {});
  }
}

// Amazon's "Continue shopping" page is a form with its answer already filled in.
// Submit only that form. Pages that ask a visitor to type characters stay blocked.
const AMAZON_CONTINUE_PATH = /^\/errors(?:_page)?\/validateCaptcha$/;
// Keep each Amazon store's session cookie so later visits don't hit the page again.
const storeCookies = new Map();

async function continueAmazonCheck(context, page, store) {
  if (!store.host.startsWith("www.amazon.")) return false;
  const action = await page.evaluate(() => {
    const form = document.querySelector('form[action*="validateCaptcha"]');
    if (!form || document.querySelector('#captchacharacters, img[src*="captcha" i]') ||
        [...form.querySelectorAll("input")].some((input) => input.type !== "hidden")) {
      return null;
    }
    const target = new URL(form.getAttribute("action"), location.href);
    for (const [name, value] of new FormData(form)) target.searchParams.append(name, String(value));
    return target.href;
  }).catch(() => null);
  const target = action && publicHttps(action);
  if (!target || target.hostname !== store.host || !AMAZON_CONTINUE_PATH.test(target.pathname)) return false;
  const response = await context.request.get(target.href, { maxRedirects: 0, timeout: 6500, failOnStatusCode: false });
  return response.status() < 400;
}

export async function discoverMerchantImage(browser, target, deal, { screenshot = false } = {}) {
  const { store, url, id } = target;
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    serviceWorkers: "block",
    acceptDownloads: false,
    locale: deal.region === "INDIA" ? "en-IN" : "en-CA",
  });
  if (storeCookies.has(store.host)) await context.addCookies(storeCookies.get(store.host));

  try {
    await context.routeWebSocket("**/*", (route) => route.close());
    const page = await context.newPage();
    const allowed = new Set([store.host, ...store.media]);
    let requests = 0;
    await context.route("**/*", async (route) => {
      const request = route.request();
      const targetUrl = publicHttps(request.url());
      const isNavigation = request.isNavigationRequest();
      if (!targetUrl || !allowed.has(targetUrl.hostname) || request.method() !== "GET" ||
          ++requests > 120 ||
          (isNavigation && (targetUrl.hostname !== store.host || classifyDestination(targetUrl)?.id !== id)) ||
          !["document", "image", "stylesheet", "script"].includes(request.resourceType())) {
        await route.abort();
        return;
      }
      await fulfillWithoutRedirects(route);
    });

    let response = await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 14_000 });
    if (await continueAmazonCheck(context, page, store)) {
      response = await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 14_000 });
    }
    if ([403, 429].includes(response?.status())) {
      return { reason: `merchant-http-${response.status()}`, blocked: true };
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
      return {
        reason: "product-heading-unavailable",
        blocked: /access denied|site maintenance|robot check|just a moment|captcha|^amazon\.in$/i.test(pageTitle),
      };
    }

    if (store.host.startsWith("www.amazon.")) {
      storeCookies.set(store.host, await context.cookies(`https://${store.host}/`));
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

    return await verifyGallery(context, images, allowed, listingTitle, deal.imageUrl, screenshot);
  } catch (error) {
    return { reason: error.name === "TimeoutError" ? "timeout" : "capture-unavailable", retryable: true };
  } finally {
    await context.close();
  }
}

export async function verifyMyntraGallery(browser, store, listingTitle, images, originalImage) {
  const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: false });
  try {
    return await verifyGallery(context, images, new Set(store.media), listingTitle, originalImage, false, true);
  } finally {
    await context.close();
  }
}

async function verifyGallery(context, images, allowed, listingTitle, originalImage, screenshot, requirePhoto = false) {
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
    await fulfillWithoutRedirects(route, requirePhoto);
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

    const metadata = { listingTitle, sourceImage: imageUrl.href, dimensions };
    if (publicHttps(originalImage)?.href === imageUrl.href) {
      return { ...metadata, reason: "current-image-verified" };
    }
    if (!screenshot) return { ...metadata, reason: "image-discovered" };
    const capture = await image.screenshot({ omitBackground: true, timeout: 4500 });
    return { ...metadata, capture, reason: "captured" };
  }
  return { reason: "gallery-image-unavailable" };
}
