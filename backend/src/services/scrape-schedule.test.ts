import { beforeEach, expect, mock, test } from "bun:test";
import { SUBREDDIT_CONFIG } from "../config/constants";

type Schedule = { name: string; pattern: string; key: string };
let schedules: Map<string, Schedule>;
const keyOf = (name: string, pattern: string) => `${name}::${pattern}`;

mock.module("../lib/logger", () => ({
  default: { info() {}, debug() {}, warn() {}, error() {} },
}));
mock.module("../lib/prisma", () => ({ default: {} }));
mock.module("../lib/redis", () => ({
  getRedisConnection: () => ({ status: "ready" }),
  getRedisWorkerConnection: () => ({ status: "ready" }),
  shouldUseRedisCache: () => false,
}));
mock.module("bullmq", () => ({
  // Like BullMQ, a schedule is identified by its name and cron pattern.
  Queue: class {
    async add(name: string, _: unknown, options: { repeat: { pattern: string } }) {
      const { pattern } = options.repeat;
      const key = keyOf(name, pattern);
      schedules.set(key, { name, pattern, key });
    }
    async removeRepeatable(name: string, { pattern }: { pattern: string }) {
      return schedules.delete(keyOf(name, pattern));
    }
    async getRepeatableJobs() {
      return [...schedules.values()];
    }
    async removeRepeatableByKey(key: string) {
      return schedules.delete(key);
    }
  },
  Worker: class {},
}));
const { scheduleScrapeJobs } = await import("./queues");

const wantedNames = Object.entries(SUBREDDIT_CONFIG)
  .flatMap(([region, names]) =>
    names.flatMap((name) =>
      ["new", "rising", "hot"].map(
        (sort) => `scrape-${region.toLowerCase()}-${name.toLowerCase()}-${sort}`,
      ),
    ),
  )
  .sort();
const names = () => [...schedules.values()].map((job) => job.name).sort();

beforeEach(() => {
  schedules = new Map();
});

test("schedules every configured subreddit once per sort", async () => {
  await scheduleScrapeJobs();
  expect(names()).toEqual(wantedNames);
  const first = [...schedules.keys()];
  await scheduleScrapeJobs();
  expect([...schedules.keys()]).toEqual(first);
});

test("removes retired subreddits and copies left at an old time", async () => {
  const [region, [name]] = Object.entries(SUBREDDIT_CONFIG).at(-1)!;
  for (const old of [
    "scrape-india-indiadeals-new",
    "scrape-canada-dailydealscanada-hot",
    `scrape-${region.toLowerCase()}-${name.toLowerCase()}-new`,
  ]) {
    const pattern = "59 * * * *";
    schedules.set(keyOf(old, pattern), { name: old, pattern, key: keyOf(old, pattern) });
  }
  await scheduleScrapeJobs();
  expect(names()).toEqual(wantedNames);
});
