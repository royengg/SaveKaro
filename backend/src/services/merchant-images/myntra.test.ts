import { expect, test } from "bun:test";
import { classifyAutomaticImageDestination } from "./destination";
import { discoverMyntraImage } from "./myntra";
import type { requestOnce } from "./public-https";

const page = "https://www.myntra.com/shoes/brand/blue-shoes/41276138/buy";
const short = "https://myntr.it/test123";
const oneLink = "https://myntra.onelink.me/eWcy";
const asset = "https://assets.myntassets.com/h_720/assets/2026/12/1/shoes.jpg";
const product = { "@type": "Product", name: "Blue shoes", sku: "41276138", url: page, image: asset };
const json = (value: unknown) => '<script type="application/ld+json">' + JSON.stringify(value) + "</script>";
const canonical = '<link rel="canonical" href="' + page + '">';
const gallery = '<h1 class="pdp-name">Blue shoes</h1><div class="image-grid-container">' +
  '<div class="image-grid-image" style="background-image:url(' + asset + ')"></div></div>';
const og = '<meta property="og:type" content="product"><meta property="og:title" content="Blue shoes">' +
  '<meta property="og:url" content="' + page + '"><meta property="og:image" content="' + asset + '">';

function fixture(body: string, redirects: string[] = [], status = 200) {
  const requests: string[] = [];
  const get: typeof requestOnce = async (url, method, signal) => {
    signal.throwIfAborted();
    requests.push(url.href);
    const location = redirects[requests.length - 1];
    return { url, status: location ? 302 : status, headers: { location }, body: location ? "" : body };
  };
  const run = (url = page) => discoverMyntraImage(new URL(url), async (listingTitle, images) => ({
    reason: "image-discovered", listingTitle, sourceImage: images[0],
  }), get);
  return { run, requests };
}

test("direct, numeric and short links share the same store cooldown", () => {
  for (const productUrl of [short, oneLink, page, "https://www.myntra.com/41276138"]) {
    expect(classifyAutomaticImageDestination({ productUrl, title: "Blue shoes" })).toMatchObject({
      kind: "myntra", host: "www.myntra.com",
    });
  }
});

test("validates a same-product canonical redirect and Product metadata", async () => {
  const sample = fixture(json({ "@graph": [product] }), [page]);
  expect(await sample.run("https://www.myntra.com/41276138")).toMatchObject({
    sourceImage: asset, listingTitle: product.name, status: 200, host: "www.myntra.com",
  });
});

test("decodes product-only envelopes without visiting affiliate trackers", async () => {
  for (const domain of ["trackingv3.linkredirect.in", "linkredirect.in"]) {
    const sample = fixture(canonical + gallery, ["https://" + domain + "/visitretailer/2468?dl=" + encodeURIComponent(page)]);
    expect((await sample.run(short)).sourceImage).toBe(asset);
    expect(sample.requests).toEqual([short, page]);
  }
  const sample = fixture(og);
  expect((await sample.run(oneLink + "?af_web_dp=" + encodeURIComponent(page))).sourceImage).toBe(asset);
  expect(sample.requests).toEqual([page]);
  const chain = fixture(og, [oneLink + "/token", page]);
  expect((await chain.run(short)).sourceImage).toBe(asset);
});

test("rejects foreign, insecure, ambiguous and non-product destinations before another request", async () => {
  for (const location of ["http://www.myntra.com/41276138", "https://127.0.0.1/", "https://user@www.myntra.com/41276138",
    "https://www.myntra.com.evil.org/41276138", "https://www.myntra.com:444/41276138",
    "https://www.myntra.com/nike", "https://linkredirect.in/visitretailer/999?dl=" + page,
    oneLink + "?af_web_dp=" + page + "&af_web_dp=" + page, oneLink + "?af_web_dp=https://example.com/"]) {
    const sample = fixture(og, [location]);
    expect((await sample.run(short)).sourceImage).toBeUndefined();
    expect(sample.requests).toEqual([short]);
  }
  const changed = fixture(og, [page.replace("41276138", "41276139")]);
  expect((await changed.run()).reason).toBe("invalid-product-page");
  expect(changed.requests).toEqual([page]);
  const loop = fixture(og, Array(8).fill(short));
  expect((await loop.run(short)).reason).toBe("short-link-rejected");
  expect(loop.requests).toHaveLength(5);
});

test("maintenance, denial, incomplete short links and missing metadata stay distinct", async () => {
  expect(await fixture("<title>Site Maintenance</title>" + og).run()).toMatchObject({
    reason: "merchant-maintenance", pageTitle: "Site Maintenance", blocked: true, status: 200,
  });
  for (const status of [200, 403, 429]) {
    const result = await fixture("<title>Access denied ?secret=abc</title>" + og, [], status).run();
    expect(result).toMatchObject({ reason: "merchant-access-restricted", blocked: true });
    expect(JSON.stringify(result)).not.toContain("secret");
  }
  expect((await fixture(og, [], 503).run()).retryable).toBe(true);
  expect((await fixture(og, [], 404).run()).reason).toBe("invalid-product-page");
  expect((await fixture(og).run(short)).reason).toBe("short-link-unresolved");
  expect((await fixture("<h1>Shop</h1>").run()).reason).toBe("product-metadata-unavailable");
  expect((await fixture(canonical + '<h1 class="pdp-name">Shoes</h1>').run()).reason).toBe("gallery-image-unavailable");
});

test("rejects mismatched product identity, recommendations and non-catalog assets", async () => {
  for (const html of [canonical.replace("41276138", "41276139") + gallery, gallery,
    json({ ...product, sku: "12345678" }), json({ ...product, url: page.replace("41276138", "12345678") }),
    og.replace('content="product"', 'content="website"'), canonical + gallery.replace("image-grid-container", "recommendations"),
    ...["logo.jpg", "placeholder.jpg", "banner.jpg", "test.svg", "test.jpg?token=abc"].map(file => og.replace("shoes.jpg", file)),
    og.replace("assets.myntassets.com", "assets.myntassets.com.example.org")]) {
    expect((await fixture(html).run()).sourceImage).toBeUndefined();
  }
});

test("does not lose a selected variant during redirects or gallery fallback", async () => {
  const sample = fixture(og, [page]);
  expect((await sample.run(page + "?sku=123")).reason).toBe("invalid-product-page");
  expect((await fixture(canonical + gallery).run(page + "?color=blue")).sourceImage).toBeUndefined();
});
