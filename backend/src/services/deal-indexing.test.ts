import { describe, expect, mock, test } from "bun:test";

mock.module("../lib/prisma", () => ({ default: {} }));

const { lastModified, merchantListingSignal } = await import("./deal-indexing");

const DAY = 86_400_000;
const now = Date.parse("2026-12-21T08:00:00Z");
const link = "https://www.amazon.in/dp/B0SIGNAL00";
const check = (outcome: string | null, overrides: Record<string, unknown> = {}) => ({
  productUrl: link,
  listingTitle: null,
  outcome,
  ...overrides,
});

describe("merchant listing signal", () => {
  test("the store showing the product, with or without a usable photo, verifies the listing", () => {
    for (const outcome of ["image-discovered", "current-image-verified", "captured", "gallery-image-unavailable"]) {
      expect(merchantListingSignal({ productUrl: link }, check(outcome)), outcome).toBe("verified");
    }
  });

  test("a listing found earlier stays verified through later bot checks and retries", () => {
    for (const outcome of ["merchant-blocked", "timeout", "capture-unavailable", "merchant-fetch-unavailable"]) {
      expect(merchantListingSignal({ productUrl: link }, check(outcome, { listingTitle: "Livpure Zencool 48L" })), outcome)
        .toBe("verified");
    }
  });

  test("only a store answering without the product counts against it", () => {
    for (const outcome of ["listing-unavailable", "invalid-product-page", "product-page-unavailable"]) {
      expect(merchantListingSignal({ productUrl: link }, check(outcome)), outcome).toBe("unavailable");
    }
  });

  test("bot checks, rate limits, outages, pending backfills and unsupported stores are inconclusive", () => {
    for (const outcome of [
      null, "merchant-blocked", "merchant-http-403", "merchant-http-429", "merchant-access-restricted",
      "merchant-maintenance", "merchant-unavailable", "timeout", "attempts-exhausted", "backfill-pending",
      "product-heading-unavailable", "product-metadata-unavailable", "unsupported-store", "inactive-deal",
    ]) {
      expect(merchantListingSignal({ productUrl: link }, check(outcome)), String(outcome)).toBe("unknown");
    }
    expect(merchantListingSignal({ productUrl: link }, null)).toBe("unknown");
  });

  test("a check of an older link says nothing about the current one", () => {
    expect(merchantListingSignal({ productUrl: link }, check("image-discovered", { productUrl: "https://www.amazon.in/dp/B0OLDLINK0" })))
      .toBe("unknown");
    expect(merchantListingSignal({ productUrl: link }, check("listing-unavailable", { productUrl: null }))).toBe("unknown");
  });
});

describe("last modified", () => {
  test("is the newest of publication, cleaned title and recorded price", () => {
    const createdAt = new Date(now - 100 * DAY);
    expect(lastModified({ createdAt, titleProcessedAt: null }, { points: 0, distinctPrices: 0, lastRecordedAt: null }))
      .toEqual(createdAt);
    expect(lastModified({ createdAt, titleProcessedAt: new Date(now - 90 * DAY) },
      { points: 3, distinctPrices: 2, lastRecordedAt: new Date(now - 5 * DAY) })).toEqual(new Date(now - 5 * DAY));
  });
});
