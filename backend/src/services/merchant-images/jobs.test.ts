import { beforeEach, describe, expect, mock, test } from "bun:test";

type Row = {
  dealId: string;
  nextAttemptAt: Date | null;
  attempts: number;
  outcome: string | null;
  imageUrl?: string | null;
  deal: {
    productUrl: string;
    title: string;
    imageUrl: string | null;
    region: "INDIA";
    storeKey?: string;
    isActive: boolean;
    expiresAt: Date | null;
  };
};

let rows: Row[] = [];

function matches(row: Row, where: Record<string, any>) {
  return (!where.dealId || row.dealId === where.dealId) &&
    (!("attempts" in where) || row.attempts === where.attempts) &&
    (!where.nextAttemptAt || row.nextAttemptAt?.getTime() === where.nextAttemptAt.getTime());
}

mock.module("../../lib/prisma", () => ({
  default: {
    dealMerchantImage: {
      async findFirst({ where }: { where: {
        nextAttemptAt: { lte: Date };
        outcome?: null | string | { not: string };
        imageUrl?: { not: null };
        deal?: { OR: [{ storeKey: null }, { storeKey: { notIn: string[] } }] };
      } }) {
        const due = rows.filter((row) => {
          if (!row.nextAttemptAt || row.nextAttemptAt > where.nextAttemptAt.lte) return false;
          if (row.deal.storeKey && where.deal?.OR[1].storeKey.notIn.includes(row.deal.storeKey)) return false;
          if (where.imageUrl) return !!row.imageUrl;
          if (where.outcome && typeof where.outcome === "object") {
            return row.outcome !== null && row.outcome !== where.outcome.not;
          }
          return row.outcome === where.outcome;
        });
        due.sort((a, b) => a.nextAttemptAt!.getTime() - b.nextAttemptAt!.getTime());
        return due[0] ? structuredClone(due[0]) : null;
      },
      async updateMany({ where, data }: { where: Record<string, any>; data: Partial<Row> }) {
        const found = rows.filter((row) => matches(row, where));
        for (const row of found) Object.assign(row, data);
        return { count: found.length };
      },
    },
  },
}));

const { blockedRetryDelay, createMerchantImageProcessor } = await import("./jobs");

const amazonDeal = (id: string): Row => ({
  dealId: id,
  nextAttemptAt: new Date(Date.now() - 1000),
  attempts: 0,
  outcome: null,
  deal: {
    productUrl: `https://www.amazon.in/dp/B0CFY3JPV${id}`,
    title: "Motomax Helmet and Visor Cleaner Foam",
    imageUrl: "https://preview.redd.it/example.png",
    region: "INDIA",
    isActive: true,
    expiresAt: null,
  },
});

beforeEach(() => {
  rows = [];
});

describe("merchant image jobs", () => {
  test("retries a deal later when the store shows a bot check", async () => {
    rows = [amazonDeal("1")];
    const process = createMerchantImageProcessor(async () => ({ reason: "product-heading-unavailable", blocked: true }));

    await process();

    expect(rows[0].outcome).toBe("merchant-blocked");
    expect(rows[0].attempts).toBe(1);
    expect(rows[0].nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + 29 * 60 * 1000);
  });

  test("records the blocked reason after the blocked retries run out", async () => {
    rows = [{ ...amazonDeal("1"), attempts: 5, outcome: "merchant-blocked" }];
    const process = createMerchantImageProcessor(async () => ({ reason: "merchant-http-429", blocked: true }));

    await process();

    expect(rows[0].outcome).toBe("merchant-http-429");
    expect(rows[0].nextAttemptAt).toBeNull();
    expect(rows[0].attempts).toBe(0);
  });

  test("publishes an image found on a blocked retry", async () => {
    rows = [{ ...amazonDeal("1"), attempts: 4, outcome: "merchant-blocked" }];
    const process = createMerchantImageProcessor(async () => ({
      reason: "image-discovered",
      sourceImage: "https://m.media-amazon.com/images/I/61QZUhs5IpL._SL1500_.jpg",
      listingTitle: "Motomax Helmet and Visor Cleaner Foam, 200ml",
    }));

    await process();

    expect(rows[0].outcome).toBe("image-discovered");
    expect(rows[0].imageUrl).toBe("https://m.media-amazon.com/images/I/61QZUhs5IpL._SL1500_.jpg");
  });

  test("spaces out visits to the same store without spending attempts", async () => {
    rows = [amazonDeal("1"), amazonDeal("2")];
    const visited: string[] = [];
    const process = createMerchantImageProcessor(async (_target, deal) => {
      visited.push(deal.productUrl);
      return { reason: "gallery-image-unavailable" };
    });

    await process();
    await process();

    expect(visited).toHaveLength(1);
    const waiting = rows.find((row) => row.outcome === null)!;
    expect(waiting.attempts).toBe(0);
    expect(waiting.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + 15_000);
  });

  test("backs off blocked retries up to twelve hours", () => {
    expect(blockedRetryDelay(1)).toBe(30 * 60 * 1000);
    expect(blockedRetryDelay(3)).toBe(2 * 60 * 60 * 1000);
    expect(blockedRetryDelay(6)).toBe(12 * 60 * 60 * 1000);
  });
});

test("reserves turns for overdue retries and backfill even with continuous fresh work", async () => {
  for (const outcome of ["backfill-pending", "merchant-blocked", null]) {
    for (let i = 0; i < 8; i++) {
      const row = amazonDeal(String(i));
      row.deal.title = outcome ?? "fresh";
      row.outcome = outcome;
      rows.push(row);
    }
  }
  const visited: string[] = [];
  const process = createMerchantImageProcessor(async (_, deal) => {
    visited.push(deal.title);
    return { reason: "gallery-image-unavailable" };
  }, { storeVisitGapMs: 0 });
  for (let i = 0; i < 6; i++) await process();
  expect(visited).toEqual(["fresh", "fresh", "backfill-pending", "fresh", "merchant-blocked", "backfill-pending"]);
});

test("a blocked store delays a due retry without spending its attempt or losing its priority", async () => {
  rows = [amazonDeal("1"), { ...amazonDeal("2"), outcome: "merchant-blocked", attempts: 3 }];
  const process = createMerchantImageProcessor(async () => ({ reason: "merchant-maintenance", blocked: true }));
  await process();
  await process();
  expect(rows[1].attempts).toBe(3);
  expect(rows[1].outcome).toBe("merchant-blocked");
  expect(rows[1].nextAttemptAt!.getTime()).toBeGreaterThan(Date.now() + 29 * 60 * 1000);
});

test("a short-link job snapshots the original affiliate URL and preserves the Reddit image on failure", async () => {
  const row = amazonDeal("1");
  row.deal.productUrl = "https://myntr.it/example?affiliate=original";
  rows = [row];
  const process = createMerchantImageProcessor(async () => ({ reason: "invalid-product-page" }));
  await process();
  expect(row).toMatchObject({
    productUrl: row.deal.productUrl, originalImage: row.deal.imageUrl, imageUrl: null, outcome: "invalid-product-page",
  });
});

test("renews six hours early and preserves the replacement across failed refreshes", async () => {
  const row = amazonDeal("1");
  rows = [row];
  const sourceImage = "https://m.media-amazon.com/images/I/61QZUhs5IpL.jpg";
  const listingTitle = "Motomax Helmet and Visor Cleaner Foam, 200ml";
  await createMerchantImageProcessor(async () => ({ reason: "image-discovered", sourceImage, listingTitle }))();
  const validUntil = (row as Row & { validUntil: Date }).validUntil;
  expect(validUntil.getTime() - row.nextAttemptAt!.getTime()).toBe(6 * 3600000);
  for (const attempts of [0, 2]) {
    row.nextAttemptAt = new Date(0);
    row.attempts = attempts;
    await createMerchantImageProcessor(async () => ({ reason: "timeout", retryable: true }))();
    expect(row).toMatchObject({ imageUrl: sourceImage, listingTitle, validUntil, originalImage: row.deal.imageUrl });
    expect(row.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
  }
});

test("a paused merchant does not stall other stores or rewrite their queue", async () => {
  rows = [amazonDeal("1"), amazonDeal("2"), amazonDeal("3")];
  for (const row of rows) row.deal.storeKey = "amazon";
  rows[2].deal.storeKey = "myntra";
  rows[2].deal.productUrl = "https://myntr.it/example";
  rows[2].outcome = "backfill-pending";
  const pendingTime = rows[1].nextAttemptAt;
  const visits: string[] = [];
  const run = createMerchantImageProcessor(async (_, deal) => {
    visits.push(deal.storeKey!);
    return { reason: "merchant-maintenance", blocked: true };
  });
  await run();
  await run();
  expect(visits).toEqual(["amazon", "myntra"]);
  expect(rows[1].nextAttemptAt).toEqual(pendingTime);
  expect(rows[1].attempts).toBe(0);
});
