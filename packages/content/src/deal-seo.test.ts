import { describe, expect, test } from "bun:test";
import {
  dealIndexability,
  dealMetaDescription,
  dealPageTitle,
  hasMeaningfulTitle,
  type DealSeoInput,
} from "./deal-seo";

const now = Date.parse("2026-12-15T08:00:00Z");
const deal = (overrides: Partial<DealSeoInput> = {}): DealSeoInput => ({
  title: "Livpure Zencool Personal Air Cooler 48L @5799",
  store: "Amazon",
  productUrl: "https://www.amazon.in/dp/B0SEO00000",
  dealPrice: "5799.00",
  originalPrice: "9990.00",
  discountPercent: 42,
  currency: "INR",
  status: "ACTIVE",
  isActive: true,
  expiresAt: null,
  createdAt: new Date(now - 2 * 3_600_000),
  ...overrides,
});

describe("deal indexing policy", () => {
  test("a recent merchant deal with a product name is indexable", () => {
    expect(dealIndexability(deal(), now)).toBe("indexable");
  });

  test("Search Console's '@137 🔥' example and generic roundup titles are not indexed", () => {
    expect(dealIndexability(deal({ title: "@137 🔥" }), now)).toBe("thin-title");
    expect(dealIndexability(deal({ title: "Deals for today" }), now)).toBe("thin-title");
    expect(dealIndexability(deal({ title: "Top deals on amazon" }), now)).toBe("thin-title");
    expect(hasMeaningfulTitle("Is this good at 155k.")).toBe(false);
  });

  test("a cleaned or verified listing title rescues a thin pasted title", () => {
    expect(dealIndexability(deal({ title: "@137 🔥", cleanTitle: "Dishwashing Gloves Kitchen Cleaning" }), now))
      .toBe("indexable");
  });

  test("inactive, expired, removed and stale deals stay reachable but are not indexed", () => {
    expect(dealIndexability(deal({ isActive: false }), now)).toBe("inactive");
    expect(dealIndexability(deal({ status: "EXPIRED" }), now)).toBe("inactive");
    expect(dealIndexability(deal({ expiresAt: new Date(now - 1000) }), now)).toBe("expired");
    expect(dealIndexability(deal({ createdAt: new Date(now - 31 * 86_400_000) }), now)).toBe("stale");
  });

  test("Reddit discussions and storeless posts are not deal pages", () => {
    expect(dealIndexability(deal({ productUrl: "https://www.reddit.com/r/deals/comments/abc/" }), now))
      .toBe("no-merchant");
    expect(dealIndexability(deal({ store: null }), now)).toBe("no-merchant");
  });
});

describe("deal metadata", () => {
  test("titles name the store once", () => {
    expect(dealPageTitle(deal())).toBe("Livpure Zencool Personal Air Cooler 48L @5799 at Amazon");
    expect(dealPageTitle(deal({ title: "Amazon Basics Laptop Sleeve" }))).toBe("Amazon Basics Laptop Sleeve");
  });

  test("descriptions use stored facts and never a bare link", () => {
    const description = dealMetaDescription(deal({ description: "https://amzn.to/4vRWlqk" }));
    expect(description).toBe(
      "Livpure Zencool Personal Air Cooler 48L @5799 on Amazon for ₹5,799 (was ₹9,990). 42% off. " +
        "Check the latest price and coupon terms with the store.",
    );
    expect(description).not.toContain("amzn.to");
  });

  test("descriptions do not invent a price", () => {
    const description = dealMetaDescription(deal({ dealPrice: null, originalPrice: null, discountPercent: null }));
    expect(description).not.toMatch(/₹|% off/);
  });
});
