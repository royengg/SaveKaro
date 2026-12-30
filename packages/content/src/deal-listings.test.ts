import { describe, expect, test } from "bun:test";
import {
  isFeedListing,
  listingPageLinks,
  listingPath,
  listingTitle,
  parseListingPath,
  type ListingScope,
} from "./deal-listings";

const all: ListingScope = { kind: "all", slug: null, region: "INDIA" };

describe("listing addresses", () => {
  test("every listing has one address that reads back as itself", () => {
    for (const scope of [
      all,
      { ...all, region: "WORLD" },
      { kind: "category", slug: "home-kitchen", region: "INDIA" },
      { kind: "store", slug: "bestbuy", region: "CANADA" },
    ] satisfies ListingScope[]) {
      for (const page of [1, 2, 37]) {
        expect(parseListingPath(listingPath(scope, page))).toEqual({ scope, page });
      }
    }
    expect(listingPath(all)).toBe("/deals");
    expect(listingPath({ ...all, region: "CANADA" }, 3)).toBe("/deals/canada/page/3");
  });

  test("anything else is not a listing", () => {
    for (const path of [
      "/", "/deals/", "/deals/india", "/deals/page", "/deals/page/0", "/deals/page/02", "/deals/page/-1",
      "/deals/page/2/3", "/deals/page/99999", "/deals/page/2/canada", "/category", "/category/", "/store/a%20b",
      "/category/Fashion", "/category/fashion--x", "/categories", "/deal/abc",
    ]) {
      expect(parseListingPath(path), path).toBeNull();
    }
  });

  test("only the first page of a category or store in India is the live feed", () => {
    const store: ListingScope = { kind: "store", slug: "amazon", region: "INDIA" };
    expect(isFeedListing(store, 1)).toBe(true);
    expect(isFeedListing(store, 2)).toBe(false);
    expect(isFeedListing({ ...store, region: "WORLD" }, 1)).toBe(false);
    expect(isFeedListing(all, 1)).toBe(false);
  });

  test("titles tell regions and pages apart", () => {
    const titles = (["INDIA", "CANADA", "WORLD"] as const).flatMap((region) =>
      [1, 2].map((page) => listingTitle({ kind: "category", label: "Gaming", region, page })));
    expect(new Set(titles).size).toBe(6);
  });
});

describe("page links", () => {
  test("name the ends, the neighbours and even steps", () => {
    expect(listingPageLinks(1, 1)).toEqual([1]);
    expect(listingPageLinks(1, 4)).toEqual([1, 2, 3, 4]);
    expect(listingPageLinks(8, 23)).toEqual([1, null, 5, 6, 7, 8, 9, 10, null, 15, null, 20, null, 23]);
  });

  test("reach every page within two links of the first, without long rows", () => {
    for (const pages of [2, 11, 41, 60]) {
      const reached = new Set(listingPageLinks(1, pages));
      for (const page of [...reached]) if (page) for (const next of listingPageLinks(page, pages)) reached.add(next);
      for (let page = 1; page <= pages; page += 1) {
        expect(reached.has(page), `${page} of ${pages}`).toBe(true);
        expect(listingPageLinks(page, pages).filter(Boolean).length).toBeLessThanOrEqual(18);
      }
    }
    expect(listingPageLinks(500, 1_667).filter(Boolean).length).toBeLessThanOrEqual(18);
  });
});
