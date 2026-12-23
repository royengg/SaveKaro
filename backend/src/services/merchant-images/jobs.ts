import type { Prisma } from "@prisma/client";
import prisma from "../../lib/prisma";
import { classifyAutomaticImageDestination, type AutomaticImageDestination } from "./destination";
import type { MerchantImageDiscovery } from "./browser.mjs";

const MAX_ATTEMPTS = 3;
const LEASE_MS = 120_000;
const RETRY_MS = 120_000;
const LINK_LIFETIME_MS = 23 * 60 * 60 * 1000;
// Renew while the old URL can still be served. Never extend validity without discovery.
const REFRESH_LEAD_MS = 6 * 60 * 60 * 1000;
const RECOVERY_MS = 4 * 60 * 60 * 1000;
const BLOCKED_PAUSE_MS = 30 * 60 * 1000;
const MAX_BLOCKED_PAUSE_MS = 12 * 60 * 60 * 1000;
// Bot checks are usually temporary, so blocked pages get more, slower retries than other failures.
const MAX_BLOCKED_ATTEMPTS = 6;
const BLOCKED_OUTCOME = "merchant-blocked";
// Space out page visits to one store so a burst of new deals does not trigger its bot checks.
const STORE_VISIT_GAP_MS = 20_000;

const dealSelect = {
  productUrl: true,
  title: true,
  imageUrl: true,
  region: true,
  storeKey: true,
  isActive: true,
  expiresAt: true,
} as const;

type DealSnapshot = Prisma.DealGetPayload<{ select: typeof dealSelect }>;
type Discovery = (target: AutomaticImageDestination, deal: DealSnapshot) => Promise<MerchantImageDiscovery>;

export function blockedRetryDelay(attempts: number): number {
  return Math.min(BLOCKED_PAUSE_MS * 2 ** Math.max(attempts - 1, 0), MAX_BLOCKED_PAUSE_MS);
}

// Weighted turns keep fresh deals responsive and reserve capacity for both
// retries (including daily refreshes) and historical jobs under sustained load.
const turns = ["fresh", "refresh", "backfill", "fresh", "retry", "backfill"] as const;
const queues = {
  fresh: { outcome: null },
  refresh: { imageUrl: { not: null } },
  retry: { outcome: { not: "backfill-pending" } },
  backfill: { outcome: "backfill-pending" },
} satisfies Record<typeof turns[number], Prisma.DealMerchantImageWhereInput>;

async function nextDue(now: Date, turn: number, cooling: string[]) {
  const priority = new Set([turns[turn], "fresh", "retry", "backfill"] as const);
  for (const queue of priority) {
    const row = await prisma.dealMerchantImage.findFirst({
      where: {
        ...queues[queue], nextAttemptAt: { lte: now },
        // Skip cooling stores in the query instead of leasing and rewriting
        // hundreds of jobs for the same paused merchant.
        ...(cooling.length ? { deal: { OR: [
          { storeKey: null }, { storeKey: { notIn: cooling } },
        ] } } : {}),
      },
      orderBy: [{ nextAttemptAt: "asc" }, { dealId: "asc" }],
      include: { deal: { select: dealSelect } },
    });
    if (row) return row;
  }
}

export function createMerchantImageProcessor(discover: Discovery, { storeVisitGapMs = STORE_VISIT_GAP_MS } = {}) {
  let turn = 0;
  const coolingStores = new Map<string, number>();
  const blockedUntil = new Map<string, number>();
  const lastStoreVisit = new Map<string, number>();

  return async function processNextMerchantImage(): Promise<boolean> {
    const now = new Date();
    for (const [key, until] of coolingStores) {
      if (until <= now.getTime()) coolingStores.delete(key);
    }
    const pending = await nextDue(now, turn, [...coolingStores.keys()]);
    if (!pending) return false;

    const { dealId, deal } = pending;
    const attempts = pending.attempts + 1;
    const leaseUntil = new Date(now.getTime() + LEASE_MS);
    const claimed = await prisma.dealMerchantImage.updateMany({
      where: { dealId, nextAttemptAt: pending.nextAttemptAt, attempts: pending.attempts },
      data: { nextAttemptAt: leaseUntil, attempts },
    });
    if (!claimed.count) return true;

    const lease = { dealId, nextAttemptAt: leaseUntil, attempts };
    const snapshot = {
      productUrl: deal.productUrl,
      originalTitle: deal.title,
      originalImage: deal.imageUrl,
    };
    let result: MerchantImageDiscovery;
    const target = classifyAutomaticImageDestination(deal);

    if (!deal.isActive || (deal.expiresAt && deal.expiresAt <= now)) {
      result = { reason: "inactive-deal" };
    } else if (target.kind === "skip") {
      result = { reason: target.reason };
    } else if (attempts > (pending.outcome === BLOCKED_OUTCOME ? MAX_BLOCKED_ATTEMPTS : MAX_ATTEMPTS)) {
      result = { reason: "attempts-exhausted" };
    } else {
      const pause = blockedUntil.get(target.host) ?? 0;
      const nextVisit = (lastStoreVisit.get(target.host) ?? 0) + storeVisitGapMs;
      const resumeAt = Math.max(pause, nextVisit);
      if (resumeAt > now.getTime()) {
        // Wait for the store without spending an attempt.
        await prisma.dealMerchantImage.updateMany({
          where: lease,
          data: { nextAttemptAt: new Date(resumeAt), attempts: pending.attempts },
        });
        return true;
      }

      lastStoreVisit.set(target.host, now.getTime());
      if (deal.storeKey) coolingStores.set(deal.storeKey, now.getTime() + storeVisitGapMs);
      try {
        result = await discover(target, deal);
      } catch {
        result = { reason: "merchant-fetch-unavailable", retryable: true };
      }
      if (result.blocked) {
        const until = Date.now() + BLOCKED_PAUSE_MS;
        blockedUntil.set(target.host, until);
        if (deal.storeKey) coolingStores.set(deal.storeKey, until);
      }
    }

    turn = (turn + 1) % turns.length;
    if (result.blocked && target.kind !== "skip" && attempts < MAX_BLOCKED_ATTEMPTS) {
      const retryAt = Math.max(blockedUntil.get(target.host) ?? 0, Date.now() + blockedRetryDelay(attempts));
      await prisma.dealMerchantImage.updateMany({
        where: lease,
        data: { nextAttemptAt: new Date(retryAt), outcome: BLOCKED_OUTCOME },
      });
      return true;
    }

    const retry = result.retryable && attempts < MAX_ATTEMPTS;
    const discovered = result.reason === "image-discovered" && result.sourceImage && result.listingTitle;
    const completedAt = Date.now();
    const validUntil = discovered ? new Date(completedAt + LINK_LIFETIME_MS) : null;
    const keep = !discovered && pending.imageUrl;
    const recover = keep && deal.isActive && (!deal.expiresAt || deal.expiresAt > now)
      && target.kind !== "skip" && pending.productUrl === deal.productUrl;
    const data: Prisma.DealMerchantImageUpdateManyMutationInput = retry
      ? {
        nextAttemptAt: new Date(completedAt + RETRY_MS * attempts),
        outcome: result.reason,
      }
      : keep
      ? {
        // Preserve the entire original snapshot even after retry exhaustion.
        // Presentation still checks expiry and the current deal's identity.
        outcome: result.reason,
        attempts: 0,
        nextAttemptAt: recover ? new Date(completedAt + RECOVERY_MS) : null,
      }
      : {
        ...snapshot,
        outcome: result.reason,
        nextAttemptAt: validUntil ? new Date(validUntil.getTime() - REFRESH_LEAD_MS) : null,
        attempts: 0,
        imageUrl: discovered ? result.sourceImage : null,
        listingTitle: discovered ? result.listingTitle : null,
        validUntil,
      };

    const saved = await prisma.dealMerchantImage.updateMany({
      where: {
        ...lease,
        deal: {
          productUrl: deal.productUrl,
          title: deal.title,
          imageUrl: deal.imageUrl,
          isActive: deal.isActive,
          expiresAt: deal.expiresAt,
        },
      },
      data,
    });
    if (!saved.count) {
      await prisma.dealMerchantImage.updateMany({
        where: lease,
        data: { nextAttemptAt: new Date(), attempts: 0 },
      });
    }
    return true;
  };
}
