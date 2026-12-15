import prisma from "../lib/prisma";
import { cacheGetOrSet } from "../lib/cache";
import { CACHE_TTL } from "../config/constants";
import type { HomeDealQueryInput } from "../schemas";
import {
  buildDealsOrderBy,
  buildDealsWhere,
  buildHomeBootstrapCacheKey,
  buildStoreShowcaseWhere,
  createDealsListResponse,
  getDealListSelect,
  serializeDealsForClient,
} from "./deal-query";

const HOME_STORE_SHOWCASE_LIMIT = 18;

async function queryHomeBootstrap(query: HomeDealQueryInput) {
  const { limit, region, sortBy } = query;
  const [feedRows, amazonRows, myntraRows] = await Promise.all([
    prisma.deal.findMany({
      where: buildDealsWhere(query),
      orderBy: buildDealsOrderBy(sortBy),
      skip: 0,
      take: limit + 1,
      select: getDealListSelect(false),
    }),
    prisma.deal.findMany({
      where: buildStoreShowcaseWhere("amazon", region),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: HOME_STORE_SHOWCASE_LIMIT,
      select: getDealListSelect(false),
    }),
    region === "INDIA"
      ? prisma.deal.findMany({
          where: buildStoreShowcaseWhere("myntra", region),
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: HOME_STORE_SHOWCASE_LIMIT,
          select: getDealListSelect(false),
        })
      : Promise.resolve([]),
  ]);

  return {
    success: true,
    data: {
      feed: createDealsListResponse(feedRows, 1, limit),
      amazonDeals: serializeDealsForClient(amazonRows),
      myntraDeals: serializeDealsForClient(myntraRows),
    },
  };
}

export type HomeBootstrap = Awaited<ReturnType<typeof queryHomeBootstrap>>;

/** The public, signed-out home feed. Shared by /api/deals/home and the homepage document. */
export function loadHomeBootstrap(query: HomeDealQueryInput): Promise<HomeBootstrap> {
  return query.search
    ? queryHomeBootstrap(query)
    : cacheGetOrSet(buildHomeBootstrapCacheKey(query), CACHE_TTL.DEALS_LIST, () => queryHomeBootstrap(query));
}
