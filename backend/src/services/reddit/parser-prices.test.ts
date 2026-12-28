import { expect, mock, test } from "bun:test";
import type { RedditPost } from "./client";

mock.module("../../lib/logger", () => ({
  default: { info() {}, debug() {}, warn() {}, error() {} },
}));
mock.module("../amazon-url-service", () => ({
  resolveAmazonProductUrl: async (url: string) => url,
}));
const { parseRedditPost } = await import("./parser");

const LOGO =
  "https://external-preview.redd.it/wyRlnnC4nIHWRfWMUIBnHvHMsP98N9mROJtKXbnwKWI.png?s=1";

function parse(subreddit: string, title: string, selftext = "", extra: Partial<RedditPost> = {}) {
  return parseRedditPost({
    id: "post",
    name: "t3_post",
    title,
    selftext,
    url: "https://www.amazon.in/dp/B012345678",
    permalink: `/r/${subreddit}/comments/post`,
    score: 1,
    created_utc: 1,
    thumbnail: "",
    preview: {
      images: [
        {
          source: { url: "https://preview.redd.it/photo.webp", width: 500, height: 500 },
          resolutions: [],
        },
      ],
    },
    is_self: false,
    domain: "amazon.in",
    ...extra,
  });
}

// Titles and bodies below are real posts, shortened.
test.each([
  ["TCL Smart QLED Google TV @27,990.", "Apply ₹2000 Coupon + ₹4000 Off With SBI CC", 27990],
  ["Samsung 12 Kg Washing Machine at 35490.", "Apply ₹2000 Coupon + Get ₹9000 Discount", 35490],
  ["LG Refrigerator at 30k.", "₹9000 Off SBI CC.", 30000],
  ["King Mattress at 8,543.", "*₹1,700 Off With SBI Credit Cards", 8543],
  ["Polo T-Shirt @285 ( 81% OFF )", "", 285],
  ["Wi-Fi Range Extender (2.4 GHz) @1299.", "", 1299],
  ["2.5g 995 Gold Ring for ~₹36.6K", "", 36600],
  ["Women’s Handbag at Rs.255.", "", 255],
  ["PNG Jewellers 2.5 g Gold Ring 24 kt (995) at 37,848*", "₹3000 Off with SBI Card", 37848],
])("reads the Indian price in %s", async (title, body, price) => {
  expect(await parse("topdealsforindians", title, body)).toMatchObject({
    dealPrice: price,
    currency: "INR",
  });
});

test.each([
  ["Gaming monitor at 144Hz", ""],
  ["Seagate SSD @ 56% off", "Rs 500 Coupon"],
  ["Deals go live at 10:30", ""],
  ["Sale starts at 12 AM", ""],
  ["₹200 Cashback on Orders Above ₹999", ""],
])("leaves the price empty when %s only gives other numbers", async (title, body) => {
  const deal = await parse("topdealsforindians", title, body);
  expect(deal).not.toBeNull();
  expect(deal!.dealPrice).toBeNull();
});

test("reads bare numbers as rupees only in Indian subreddits", async () => {
  const deal = await parse("consoledeals", "Elden Ring at 2199");
  expect(deal!.dealPrice).toBeNull();
});

test.each([
  ["[GPU] 9060 XT ($705 - $110 =$595.00 + Import Fees)", 595, 705],
  ["[Earbuds] AirPods Pro 3 ($329-70=$259)", 259, 329],
])("uses the final amount in %s", async (title, dealPrice, originalPrice) => {
  expect(await parse("bapcsalescanada", title)).toMatchObject({ dealPrice, originalPrice });
});

test("keeps a list price from the body when it agrees on the deal price", async () => {
  expect(
    await parse("dealsforindia", "Planter for Just ₹599!", "₹599, MRP ₹1099"),
  ).toMatchObject({ dealPrice: 599, originalPrice: 1099 });
});

test("does not mistake a product name for an order limit", async () => {
  expect(await parse("deals", "Mad Max £10.49 (was £29.99)")).toMatchObject({
    dealPrice: 10,
    originalPrice: 29,
    currency: "GBP",
  });
});

test("does not use Reddit's Amazon logo preview as the product photo", async () => {
  const deal = await parse("topdealsforindians", "Steel kettle at 474", "", {
    thumbnail: LOGO,
    preview: { images: [{ source: { url: LOGO, width: 1910, height: 1000 }, resolutions: [] }] },
  });
  expect(deal).toMatchObject({ dealPrice: 474, imageUrl: null });
});
