import assert from "node:assert/strict";
import test from "node:test";
import { classifyDealDestination, classifyDestination, displayTitle, sameDeal } from "./policy.mjs";
import { discoverMerchantImage } from "../../backend/src/services/merchant-images/browser.mjs";

test("eligibility follows the stored root and accepts exact product routes", () => {
  assert.equal(classifyDestination("https://old.reddit.com/r/deals/comments/123").reason, "reddit-root");
  assert.equal(classifyDestination("https://redd.it/abc").reason, "reddit-root");
  assert.equal(classifyDestination("https://www.myntra.com/myntra-fashion-store").reason, "not-a-product-page");
  assert.equal(classifyDestination("https://www.myntra.com.example.org/item/123/buy").reason, "unsupported-store");
  assert.equal(classifyDestination("https://user@www.amazon.in/dp/B0CFY3JPVM").reason, "unsupported-link");
  assert.equal(classifyDestination("https://www.amazon.in/dp/B0CFY3JPVM?th=1").id, "b0cfy3jpvm");
});

test("the listing supplies a name when the source is generic or describes another product", () => {
  const listing = "HP OmniBook X Laptop Next Gen AI 14-ka0068TU";
  assert.equal(displayTitle({ title: "Indeed a happy black friday" }, listing), listing);
  assert.equal(displayTitle({ title: "Acer Nitro 5 on sale" }, listing), listing);
  assert.equal(displayTitle({ title: "HP OmniBook X Laptop under ₹80k" }, listing), "HP OmniBook X Laptop under ₹80k");
});

test("an old screenshot cannot replace an image after its source deal changes", () => {
  const deal = {
    id: "deal", productUrl: "https://www.amazon.in/dp/B0CFY3JPVM?th=1",
    title: "Original", cleanTitle: null, imageUrl: "https://i.redd.it/original.jpg",
  };
  assert.equal(sameDeal(deal, deal), true);
  assert.equal(sameDeal({ ...deal, productUrl: deal.productUrl.replace("th=1", "th=2") }, deal), false);
  assert.equal(sameDeal({ ...deal, cleanTitle: "Edited" }, deal), false);
  assert.equal(sameDeal({ ...deal, imageUrl: null }, deal), false);
});

test("a roundup keeps its original even when the stored URL points to one item", () => {
  const productUrl = "https://www.amazon.in/dp/B0CFY3JPVM";
  assert.equal(classifyDealDestination({ title: "Today's Best Discounts | Megathread", productUrl }).reason, "deal-roundup");
  assert.equal(classifyDealDestination({ title: "All deals: Top Rated Picks", productUrl }).reason, "deal-roundup");
  assert.equal(classifyDealDestination({ title: "Motomax Helmet and Visor Cleaner", productUrl }).id, "b0cfy3jpvm");
});

test("Amazon India uses the product gallery and stops on blocked responses", async () => {
  const deal = {
    productUrl: "https://www.amazon.in/dp/B0CFY3JPVM",
    imageUrl: "https://preview.redd.it/original.jpg",
    region: "INDIA",
  };
  const target = classifyDestination(deal.productUrl);
  const photo = "https://m.media-amazon.com/images/I/example.jpg";
  for (const status of [200, 403, 429]) {
    let visits = 0;
    let closed = false;
    const listing = {
      goto: async () => {
        visits++;
        return { status: () => status, ok: () => status === 200 };
      },
      url: () => deal.productUrl,
      locator: () => ({ first: () => ({ textContent: async () => "Example Amazon product" }) }),
      evaluate: async () => ["https://example.org/other.jpg", photo],
    };
    const gallery = {
      route: async () => {},
      setContent: async () => {},
      locator: () => ({ evaluate: async () => ({ width: 640, height: 480 }) }),
    };
    const pages = [listing, gallery];
    const browser = {
      newContext: async () => ({
        routeWebSocket: async () => {},
        route: async () => {},
        newPage: async () => pages.shift(),
        close: async () => { closed = true; },
      }),
    };
    const result = await discoverMerchantImage(browser, target, deal);
    assert.equal(visits, 1);
    assert.equal(closed, true);
    if (status === 200) {
      assert.equal(result.reason, "image-discovered");
      assert.equal(result.sourceImage, photo);
    } else {
      assert.equal(result.blocked, true);
      assert.equal(result.sourceImage, undefined);
      assert.equal(pages.length, 1);
    }
  }
});
