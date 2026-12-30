import { Link } from "react-router-dom";
import {
  LISTING_PAGES_CLASS,
  listingPageLinks,
  listingPath,
  type DealListing,
} from "@savekaro/content/deal-listings";

/** Links to a listing's other pages. The server renders the same markup with renderListingPages. */
export function ListingPages({ listing }: { listing: DealListing }) {
  if (listing.pages < 2) return null;
  return (
    <nav className={LISTING_PAGES_CLASS} aria-label="More pages of deals">
      {listingPageLinks(listing.page, listing.pages).map((number, index) =>
        number === null ? (
          <span key={`gap-${index}`} aria-hidden="true">…</span>
        ) : (
          <Link
            key={number}
            to={listingPath(listing, number)}
            aria-current={number === listing.page ? "page" : undefined}
          >
            {number}
          </Link>
        ),
      )}
    </nav>
  );
}
