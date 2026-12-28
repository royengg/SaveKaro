import { expect, mock, test } from "bun:test";
import type { RedditPost } from "./client";

mock.module("../../lib/logger", () => ({
  default: { info() {}, debug() {}, warn() {}, error() {} },
}));
const { parseRedditPosts } = await import("./parser");
const post: RedditPost = {
  id: "post",
  name: "t3_post",
  title: "Laptop deal ₹999 - link in comments",
  selftext: "",
  url: "https://reddit.com/r/test/comments/post",
  permalink: "/r/test/comments/post",
  score: 1,
  created_utc: 1,
  thumbnail: "",
  is_self: true,
  domain: "reddit.com",
};

test("a later parse failure rejects an otherwise partially parsed batch", async () => {
  const first = {
    ...post,
    id: "first",
    name: "t3_first",
    title: "Laptop deal ₹999 50% off",
    url: "https://amazon.in/dp/B012345678",
    is_self: false,
    preview: {
      images: [
        {
          source: {
            url: "https://images.example.test/laptop.webp",
            width: 500,
            height: 500,
          },
          resolutions: [],
        },
      ],
    },
  };
  const failure = new Error("comments unavailable");
  await expect(
    parseRedditPosts([first, post], async () => {
      throw failure;
    }),
  ).rejects.toBe(failure);
});

test("intentional non-deal filtering still returns a successful empty batch", async () => {
  const comments = mock(async () => []);
  const filtered = { ...post, title: "Flipkart deal ₹999" };
  await expect(parseRedditPosts([filtered], comments)).resolves.toEqual([]);
});

test("a valid direct-product post remains parseable without comment requests", async () => {
  const comments = mock(async () => {
    throw new Error("must not fetch unnecessary comments");
  });
  const result = await parseRedditPosts(
    [
      {
        ...post,
        title: "Laptop deal ₹999 50% off",
        url: "https://amazon.in/dp/B012345678",
        is_self: false,
        preview: {
          images: [
            {
              source: {
                url: "https://images.example.test/laptop.webp",
                width: 500,
                height: 500,
              },
              resolutions: [],
            },
          ],
        },
      },
    ],
    comments,
  );
  expect(result).toHaveLength(1);
  expect(result[0]!.redditPostId).toBe("post");
  expect(comments).not.toHaveBeenCalled();
});

test("scraped deal text preserves flags and avoids splitting emoji at the description limit", async () => {
  const title = "Best gift for Mom !!! Electric Heating Belt @ 644 🇮🇳";
  const description = "x".repeat(1999);
  const deals = await parseRedditPosts([
    {
      ...post,
      title,
      selftext: description + "🔥",
      url: "https://amazon.in/dp/B012345678",
      thumbnail: "https://images.example.test/heating-belt.webp",
      is_self: false,
    },
  ]);

  expect(deals).toHaveLength(1);
  expect(deals[0]?.title).toBe(title);
  expect(deals[0]?.description).toBe(description);
});

test("scraped deal text repairs unpaired surrogates from the source", async () => {
  const deals = await parseRedditPosts([
    {
      ...post,
      title: "Laptop deal ₹999 \ud83d",
      selftext: "Community description \uddee",
      url: "https://amazon.in/dp/B012345678",
      thumbnail: "https://images.example.test/laptop.webp",
      is_self: false,
    },
  ]);

  expect(deals).toHaveLength(1);
  expect(deals[0]?.title).toBe("Laptop deal ₹999 �");
  expect(deals[0]?.description).toBe("Community description �");
});

test("bounds parallel lookups and preserves listing order despite varying latency", async () => {
  let active = 0;
  let peak = 0;
  const posts = Array.from({ length: 9 }, (_, i) => ({
    ...post, id: String(i), thumbnail: "https://images.example.test/laptop.webp",
  }));
  const result = await parseRedditPosts(posts, async (id) => {
    peak = Math.max(peak, ++active);
    await Bun.sleep(10 - Number(id));
    active--;
    return ["https://amazon.in/dp/B012345678"];
  });
  expect(peak).toBe(4);
  expect(result.map((d) => d.redditPostId)).toEqual(posts.map((p) => p.id));
});
