import prisma from "../lib/prisma";
import { cacheGetOrSet } from "../lib/cache";
import { CACHE_TTL } from "../config/constants";
import type { DealQueryInput } from "../schemas";
import {
  buildDealCacheKey,
  buildDealsOrderBy,
  buildDealsWhere,
  createDealsListResponse,
  getDealListSelect,
} from "./deal-query";

const DEAL_SEARCH_CACHE_TTL_SECONDS = 30;

export async function queryDealList(query: DealQueryInput) {
  const { page, limit, sortBy, source, showInactive } = query;
  const rows = await prisma.deal.findMany({
    where: buildDealsWhere(query),
    orderBy: buildDealsOrderBy(sortBy),
    skip: (page - 1) * limit,
    take: limit + 1,
    select: getDealListSelect(showInactive || source === "USER_SUBMITTED"),
  });
  return createDealsListResponse(rows, page, limit);
}

/** One page of the public feed. Shared by GET /api/deals and the category and store documents. */
export function loadDealList(query: DealQueryInput): ReturnType<typeof queryDealList> {
  return cacheGetOrSet(
    buildDealCacheKey(query),
    query.search ? DEAL_SEARCH_CACHE_TTL_SECONDS : CACHE_TTL.DEALS_LIST,
    () => queryDealList(query),
  );
}
