import { Link } from "react-router-dom";
import { Bookmark } from "lucide-react";
import Masonry from "react-masonry-css";
import { useSavedDeals } from "@/hooks/useDeals";
import { useAuthStore } from "@/store/authStore";
import { useFilterStore } from "@/store/filterStore";
import DealCard, { DealCardSkeleton } from "@/components/deals/DealCard";
import { EmptyState, PageHeader } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { InfiniteScrollSentinel } from "@/components/data/InfiniteScrollSentinel";

const breakpointColumns = {
  default: 4,
  1280: 4,
  1024: 3,
  768: 2,
};

export default function SavedDeals() {
  const { isAuthenticated, user } = useAuthStore();
  const { resetFilters } = useFilterStore();
  const {
    data: deals,
    total,
    isLoading,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useSavedDeals({
    enabled: isAuthenticated,
    userId: user?.id ?? null,
  });
  const hasDeals = Boolean(deals && deals.length > 0);

  return (
    <PageShell width="wide">
      <PageHeader
        icon={Bookmark}
        accent="liked"
        title="Saved Deals"
        meta={isLoading ? "Loading…" : `${total} saved`}
      />

      {!isLoading && !hasDeals ? (
        <EmptyState
          className="page-panel"
          icon={Bookmark}
          accent="liked"
          title="No saved deals yet"
          body="Tap the bookmark on any deal to keep it here."
          action={
            <Link to="/" onClick={resetFilters} className="deal-action">
              Browse deals
            </Link>
          }
        />
      ) : (
        <>
          <Masonry
            breakpointCols={breakpointColumns}
            className="masonry-grid"
            columnClassName="masonry-grid_column"
          >
            {isLoading
              ? Array.from({ length: 8 }, (_, index) => (
                  <div key={index} className="mb-4">
                    <DealCardSkeleton seed={index} />
                  </div>
                ))
              : deals?.map((deal) => (
                  <div key={deal.id} className="mb-4">
                    <DealCard
                      deal={{ ...deal, userSaved: true }}
                      placement="saved_deals"
                    />
                  </div>
                ))}
          </Masonry>
          <InfiniteScrollSentinel
            hasNextPage={Boolean(hasNextPage)}
            isFetching={isFetchingNextPage}
            onLoadMore={() => void fetchNextPage()}
          />
        </>
      )}
    </PageShell>
  );
}
