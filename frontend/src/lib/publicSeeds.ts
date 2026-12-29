import type { QueryClient } from "@tanstack/react-query";
import { HOME_BOOTSTRAP_DATA, HOME_SEED_QUERY } from "@savekaro/content/home-feed";
import { CATEGORIES_DATA, type PublicCategory } from "@savekaro/content/categories";
import { DEAL_DATA, type DealSeed } from "@savekaro/content/deal-seed";
import type { Deal } from "@/store/filterStore";
import { applyHomeBootstrap, type HomeBootstrapKeyParams } from "@/hooks/useDealQueries";
import type { HomeBootstrapResponse } from "@/hooks/_dealCacheUtils";

// Data the server embedded in a public page, so React can render the same content
// without repeating the request.
interface HomeSeed {
  query: typeof HOME_SEED_QUERY;
  response: HomeBootstrapResponse;
  loadedAt: number;
}

interface CategoriesSeed {
  categories: PublicCategory[];
  loadedAt: number;
}

function readSeed<T>(id: string): T | null {
  if (typeof document === "undefined") return null;
  const element = document.getElementById(id);
  if (!element?.textContent) return null;
  element.remove();
  try {
    return JSON.parse(element.textContent) as T;
  } catch {
    return null;
  }
}

// Seeds older than this are ignored; the page then loads as before.
const MAX_SEED_AGE_MS = 10 * 60 * 1000;

function isFresh(loadedAt: unknown): loadedAt is number {
  return typeof loadedAt === "number" && Date.now() - loadedAt < MAX_SEED_AGE_MS;
}

/** The deal ID in a /deal/:id path. */
function dealIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/deal\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

/** The embedded deal, only if it is the deal this URL asks for. */
export function validDealSeed(seed: DealSeed<Deal> | null, pathname: string): DealSeed<Deal> | null {
  const id = dealIdFromPath(pathname);
  const deal = seed?.deal;
  return id && seed?.id === id && deal?.id === id &&
    typeof deal.title === "string" && typeof deal.productUrl === "string" && deal.category?.name &&
    Number.isFinite(seed.loadedAt)
    ? seed
    : null;
}

export function primePublicSeeds(queryClient: QueryClient) {
  // An old deal is still the right deal: React Query shows it and refreshes it in the background,
  // so unlike the feeds below it has no age limit.
  const deal = typeof window === "undefined"
    ? null
    : validDealSeed(readSeed<DealSeed<Deal>>(DEAL_DATA), window.location.pathname);
  if (deal) {
    queryClient.setQueryData<Deal>(["deal", deal.id], deal.deal, {
      updatedAt: Math.min(deal.loadedAt, Date.now()),
    });
  }

  const home = readSeed<HomeSeed>(HOME_BOOTSTRAP_DATA);
  if (home?.response?.success && home.response.data?.feed && isFresh(home.loadedAt)) {
    const keyParams: HomeBootstrapKeyParams = {
      category: null,
      store: null,
      minDiscount: null,
      search: "",
      sortBy: home.query.sortBy,
      region: home.query.region,
    };
    queryClient.setQueryData(["homePublicBootstrap", keyParams], home.response.data, {
      updatedAt: home.loadedAt,
    });
    applyHomeBootstrap(queryClient, keyParams, home.response.data, home.loadedAt);
  }

  const categories = readSeed<CategoriesSeed>(CATEGORIES_DATA);
  if (Array.isArray(categories?.categories) && isFresh(categories.loadedAt)) {
    queryClient.setQueryData(["categories"], categories.categories, { updatedAt: categories.loadedAt });
  }
}
