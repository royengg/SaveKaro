import { describe, expect, test } from "bun:test";
import {
  dealIndexability,
  dealMetaDescription,
  dealPageTitle,
  hasMeaningfulTitle,
  type DealSeoInput,
} from "./deal-seo";
import {
  HOME_INITIAL_DEALS_SLOT,
  renderHomeFeedSkeleton,
  renderHomeFeedTiles,
} from "./home-feed";
import { renderCategorySkeleton, renderCategoryTiles } from "./categories";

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

describe("server-rendered public markup", () => {
  test("homepage tiles are crawlable links in the original loading grid", () => {
    const html = renderHomeFeedTiles([
      { id: "abc", title: "Nike <Air> Force", dealPrice: "6295", currency: "INR", store: "Myntra", imageUrl: "https://example.com/a.jpg" },
      { id: "def", title: "Plum Lip Balm", imageUrl: "javascript:alert(1)" },
    ]);
    expect(html).toContain('<a href="/deal/abc">Nike &lt;Air&gt; Force</a>');
    expect(html).toContain('href="/deal/def"');
    expect(html).toContain("₹6,295 · Myntra");
    expect(html).toContain('fetchpriority="high"');
    expect(html).not.toContain("javascript:");
    expect(html.startsWith('<ul class="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5"')).toBe(true);
  });

  test("an empty feed keeps the original skeleton", () => {
    expect(renderHomeFeedTiles([])).toBe(renderHomeFeedSkeleton());
    expect(renderHomeFeedSkeleton().match(/class="space-y-2"/g)).toHaveLength(10);
    expect(HOME_INITIAL_DEALS_SLOT).toBe("home-initial-deals");
  });

  test("category tiles link to the category feed", () => {
    const html = renderCategoryTiles([{ id: "1", name: "Home & Kitchen", slug: "home-kitchen", dealCount: 3 }]);
    expect(html).toContain('href="/?category=home-kitchen"');
    expect(html).toContain("Home &amp; Kitchen");
    expect(html).toContain("3 deals");
    expect(renderCategorySkeleton().match(/data-slot="skeleton"/g)).toHaveLength(10);
  });
});
