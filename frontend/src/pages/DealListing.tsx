import { lazy, Suspense, useEffect } from "react";
import { Tags, TriangleAlert } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import {
  DEAL_LISTING_SLOT,
  LISTING_ENDED_TITLE,
  LISTING_ENDED_TITLE_CLASS,
  listingDescription,
  listingHeading,
  listingPath,
  listingPosition,
  listingRegionName,
  listingTitle,
  parseListingPath,
  provisionalLabel,
  renderListingDeals,
} from "@savekaro/content/deal-listings";
import { renderHomeFeedSkeleton } from "@savekaro/content/home-feed";
import { ListingPages } from "@/components/deals/ListingPages";
import { EmptyState, PageHeader } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { useDealListing } from "@/hooks/useDealListing";
import { clearProvisionalNoindex, usePageMeta } from "@/hooks/usePageMeta";
import NotFound from "@/pages/NotFound";

const DealGrid = lazy(() => import("@/components/deals/DealGrid"));

/** /deals, and every later or regional page of a category or store. */
export default function DealListing() {
  const { pathname } = useLocation();
  const asked = parseListingPath(pathname);
  const { listing, missing, failed, isFetching, refetch } = useDealListing(asked ? pathname : null);

  const { scope, page } = asked ?? parseListingPath("/deals")!;
  const named = listing ?? { ...scope, page, label: provisionalLabel(scope) };
  usePageMeta({
    title: listingTitle(named),
    description: listingDescription(named),
    canonicalPath: listingPath(scope, page),
    indexable: listing?.indexable ?? null,
    enabled: Boolean(asked) && !missing,
  });
  useEffect(() => {
    if (failed && !missing) clearProvisionalNoindex();
  }, [failed, missing]);

  if (!asked || missing) return <NotFound />;

  return (
    <PageShell width="wide">
      <PageHeader
        icon={Tags}
        accent="today"
        title={listingHeading(named)}
        meta={listing ? listingPosition(listing) : undefined}
      />

      {failed ? (
        <EmptyState
          className="page-panel"
          role="alert"
          icon={TriangleAlert}
          accent="today"
          title="These deals didn’t load"
          body="Check your connection and try again."
          action={
            <button type="button" className="deal-action" disabled={isFetching} onClick={() => void refetch()}>
              Try again
            </button>
          }
        />
      ) : !listing ? (
        // The server fills this placeholder with the same regions, deals and page links.
        <div id={DEAL_LISTING_SLOT} dangerouslySetInnerHTML={{ __html: renderHomeFeedSkeleton() }} />
      ) : (
        <div id={DEAL_LISTING_SLOT}>
          {listing.regions.length > 1 ? (
            <nav className="content-tabs scrollbar-hide mb-4" aria-label="Deals by region">
              {listing.regions.map((region) => (
                <Link
                  key={region}
                  to={listingPath({ kind: "all", slug: null, region })}
                  aria-current={region === listing.region ? "page" : undefined}
                >
                  {listingRegionName(region)}
                </Link>
              ))}
            </nav>
          ) : null}
          <Suspense fallback={<div dangerouslySetInnerHTML={{ __html: renderListingDeals(listing) }} />}>
            {listing.deals.length > 0 || listing.endedDeals.length === 0 ? <DealGrid deals={listing.deals} /> : null}
            {listing.endedDeals.length > 0 ? (
              <>
                <h2 className={LISTING_ENDED_TITLE_CLASS}>{LISTING_ENDED_TITLE}</h2>
                <DealGrid deals={listing.endedDeals} />
              </>
            ) : null}
          </Suspense>
          <ListingPages listing={listing} />
        </div>
      )}
    </PageShell>
  );
}
