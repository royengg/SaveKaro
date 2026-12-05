import type { Prisma } from "@prisma/client";
import prisma from "../../lib/prisma";
import { classifyDealDestination, type MerchantDestination } from "./policy.mjs";
import { isMerchantImageHostEnabled } from "./config";
import type { MerchantImageDiscovery } from "./browser.mjs";

const MAX_ATTEMPTS = 3;
const LEASE_MS = 120_000;
const RETRY_MS = 120_000;
const LINK_LIFETIME_MS = 23 * 60 * 60 * 1000;
const BLOCKED_PAUSE_MS = 30 * 60 * 1000;

const dealSelect = {
  productUrl: true,
  title: true,
  imageUrl: true,
  region: true,
  isActive: true,
  expiresAt: true,
} as const;

type DealSnapshot = Prisma.DealGetPayload<{ select: typeof dealSelect }>;
type Discovery = (target: MerchantDestination, deal: DealSnapshot) => Promise<MerchantImageDiscovery>;

export function createMerchantImageProcessor(discover: Discovery) {
  const blockedUntil = new Map<string, number>();

  return async function processNextMerchantImage(): Promise<boolean> {
    const now = new Date();
    const pending = await prisma.dealMerchantImage.findFirst({
      where: { nextAttemptAt: { lte: now } },
      orderBy: [
        { outcome: { sort: "asc", nulls: "first" } },
        { nextAttemptAt: "asc" },
        { dealId: "asc" },
      ],
      include: { deal: { select: dealSelect } },
    });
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
    const target = classifyDealDestination(deal);

    if (!deal.isActive || (deal.expiresAt && deal.expiresAt <= now)) {
      result = { reason: "inactive-deal" };
    } else if (!target.store) {
      result = { reason: target.reason };
    } else if (!isMerchantImageHostEnabled(target.store.host)) {
      result = { reason: "merchant-disabled" };
    } else if (attempts > MAX_ATTEMPTS) {
      result = { reason: "attempts-exhausted" };
    } else {
      const pause = blockedUntil.get(target.store.host);
      if (pause && pause > now.getTime()) {
        await prisma.dealMerchantImage.updateMany({
          where: lease,
          data: { nextAttemptAt: new Date(pause), attempts: pending.attempts },
        });
        return true;
      }

      try {
        result = await discover(target, deal);
      } catch {
        result = { reason: "browser-unavailable", retryable: true };
      }
      if (result.blocked) {
        blockedUntil.set(target.store.host, Date.now() + BLOCKED_PAUSE_MS);
      }
    }

    const retry = result.retryable && attempts < MAX_ATTEMPTS;
    const discovered = result.reason === "image-discovered" && result.sourceImage && result.listingTitle;
    const completedAt = Date.now();
    const validUntil = discovered ? new Date(completedAt + LINK_LIFETIME_MS) : null;
    const data: Prisma.DealMerchantImageUpdateManyMutationInput = retry
      ? {
        nextAttemptAt: new Date(completedAt + RETRY_MS * attempts),
        outcome: result.reason,
      }
      : {
        ...snapshot,
        outcome: result.reason,
        nextAttemptAt: validUntil,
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
