import { useQuery } from "@tanstack/react-query";
import type { DealListing } from "@savekaro/content/deal-listings";
import api, { isNotFoundError } from "@/lib/api";
import type { Deal } from "@/store/filterStore";

export const dealListingKey = (path: string) => ["deal-listing", path] as const;

/** One listing page, as its server document shows it. A null path loads nothing. */
export function useDealListing(path: string | null) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: dealListingKey(path ?? ""),
    queryFn: async ({ signal }) => {
      const { data: listing } = await api.request<{ data: DealListing<Deal> }>(
        `/api/deals/listing?path=${encodeURIComponent(path ?? "")}`,
        { signal, auth: false, analytics: false, credentials: "omit" },
      );
      return listing;
    },
    enabled: path !== null,
    staleTime: 1000 * 60 * 2,
  });
  const missing = isNotFoundError(error);
  return { listing: missing ? undefined : data, missing, failed: Boolean(error) && !data, isFetching, refetch };
}
