import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import type { RedditPost } from "./client";

mock.module("../../lib/logger", () => ({
  default: { info() {}, debug() {}, warn() {}, error() {} },
}));
mock.module("../../lib/cache", () => ({
  cacheGet: async () => null,
  cacheSet: async () => {},
}));
const { parseRedditPost } = await import("./parser");
const { injectAffiliateTag } = await import("../affiliate-service");
const { getCanonicalStoreKey } = await import("../../lib/store-key");

const PRODUCT = "https://www.amazon.in/dp/B012345678";
const IMAGE = "https://m.media-amazon.com/images/I/product.webp";
const originalFetch = globalThis.fetch;
let requests: string[];

// Amazon answers HEAD on these hosts with 404 and only redirects a GET.
beforeEach(() => {
  requests = [];
  globalThis.fetch = mock(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    requests.push(`${method} ${url}`);
    const short = /\/\/(link\.amazon|a\.co)\//.test(url);
    const response = new Response(
      short ? "" : `<meta property="og:image" content="${IMAGE}">`,
      { status: short && method === "HEAD" ? 404 : 200 },
    );
    Object.defineProperty(response, "url", {
      value: short && method === "GET" ? PRODUCT : url,
    });
    return response;
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function post(overrides: Partial<RedditPost>): RedditPost {
  return {
    id: "post",
    name: "t3_post",
    title: "Lifelong fry pan ₹1198",
    selftext: "",
    url: "https://www.reddit.com/r/test/comments/post",
    permalink: "/r/test/comments/post",
    score: 1,
    created_utc: 1,
    thumbnail: "",
    is_self: true,
    domain: "self.test",
    ...overrides,
  };
}

test.each([
  ["body", { selftext: "Grab. https://link.amazon/B0bp3p8we" }],
  ["markdown", { selftext: "[here](https://link.amazon/B0bp3p8we)" }],
  ["link post", { url: "https://a.co/d/0fED1hm9", is_self: false }],
])("accepts an Amazon short link (%s) and stores the product page", async (_, overrides) => {
  const deal = await parseRedditPost(post(overrides));
  expect(deal).toMatchObject({
    store: "Amazon",
    productUrl: PRODUCT,
    imageUrl: IMAGE,
    dealPrice: 1198,
  });
});

test("keeps the short link when Amazon cannot be reached", async () => {
  globalThis.fetch = mock(async () => {
    throw new Error("offline");
  }) as unknown as typeof fetch;
  const deal = await parseRedditPost(
    post({ selftext: "https://link.amazon/B0bp3p8we" }),
  );
  expect(deal).toMatchObject({
    store: "Amazon",
    productUrl: "https://link.amazon/B0bp3p8we",
  });
});

test("does not look up links for posts it rejects", async () => {
  const deal = await parseRedditPost(
    post({
      title: "Which one should I buy?",
      selftext: "https://link.amazon/B0bp3p8we",
    }),
  );
  expect(deal).toBeNull();
  expect(requests).toEqual([]);
});

test.each([
  "https://media.co/d/0fED1hm9",
  "https://link.amazon.example.test/B0bp3p8we",
  "https://amzn-to.co/abc123",
])("does not mistake %s for Amazon", async (url) => {
  const deal = await parseRedditPost(post({ url, is_self: false }));
  expect(deal?.store ?? null).toBeNull();
});

test.each(["https://link.amazon/B0bp3p8we", "https://a.co/d/0fED1hm9"])(
  "treats an unresolved %s as Amazon elsewhere",
  (url) => {
    expect(getCanonicalStoreKey({ productUrl: url })).toBe("amazon");
    expect(injectAffiliateTag(url, null, "INDIA")).toContain("tag=savekaro0c-21");
  },
);
