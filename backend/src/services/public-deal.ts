import prisma from "../lib/prisma";
import { injectAffiliateTag } from "./affiliate-service";
import { decideDealIndexing, merchantCheckSelect } from "./deal-indexing";
import { dealListingLinks, type DealListingLinks } from "./deal-listings";
import { toClientDeal } from "./deal-query";

// One public representation of a deal, shared by GET /api/deals/:id and the data embedded in the
// deal document, so the app starts from exactly what the API would have returned.

const publicDealSelect = {
  id: true,
  title: true,
  cleanTitle: true,
  brand: true,
  titleProcessedAt: true,
  description: true,
  originalPrice: true,
  dealPrice: true,
  discountPercent: true,
  productUrl: true,
  imageUrl: true,
  merchantImage: { select: merchantCheckSelect },
  store: true,
  source: true,
  region: true,
  currency: true,
  redditPostId: true,
  redditScore: true,
  clickCount: true,
  upvoteCount: true,
  downvoteCount: true,
  status: true,
  isActive: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  commentCount: true,
  submittedById: true,
  category: {
    select: { id: true, name: true, slug: true, icon: true, color: true },
  },
  submittedBy: {
    select: { id: true, name: true, avatarUrl: true },
  },
} as const;

export type PublicDealRow = NonNullable<Awaited<ReturnType<typeof findPublicDealRow>>>;

export function findPublicDealRow(id: string) {
  return prisma.deal.findUnique({ where: { id }, select: publicDealSelect });
}

/**
 * The deal as any visitor may see it. `searchIndexable` is the server's own indexing decision, and
 * `links` the pages its category and store labels lead to.
 */
export function toPublicDeal(deal: PublicDealRow, searchIndexable: boolean, links: DealListingLinks): Record<string, unknown> {
  return {
    ...toClientDeal(deal),
    searchIndexable,
    ...links,
    _count: {
      comments: deal.commentCount,
      upvotes: deal.upvoteCount,
    },
    affiliateUrl: injectAffiliateTag(deal.productUrl, deal.store, deal.region),
  };
}

export async function loadPublicDeal(id: string): Promise<Record<string, unknown> | null> {
  const deal = await findPublicDealRow(id);
  if (!deal) return null;
  // The same decision as the deal's server document, so the app never contradicts it.
  const indexing = await decideDealIndexing(deal);
  return toPublicDeal(deal, indexing.indexable, await dealListingLinks(deal));
}
