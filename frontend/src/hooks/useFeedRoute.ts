import { useEffect, useLayoutEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  categoryHref,
  isFeedListing,
  parseListingPath,
  type ListingScope,
} from "@savekaro/content/deal-listings";
import { useFilterStore } from "@/store/filterStore";

export type FeedScope = ListingScope & { kind: "category" | "store"; slug: string };

/** The category or store whose feed a path shows; null on the homepage and everywhere else. */
export function feedScopeOf(pathname: string): FeedScope | null {
  const parsed = parseListingPath(pathname);
  return parsed && isFeedListing(parsed.scope, parsed.page) ? (parsed.scope as FeedScope) : null;
}

/** Whether a path shows the homepage feed, with or without a category or store. */
export const isFeedPath = (pathname: string) => pathname === "/" || feedScopeOf(pathname) !== null;

const turnOn = ({ kind, slug }: Pick<FeedScope, "kind" | "slug">, pathname: string) =>
  useFilterStore.setState({ [kind]: slug, feedPath: pathname });

/** Turns the filter on before the app first renders, so the server's deals are not blanked out. */
export function startFeedRoute(pathname: string) {
  const scope = feedScopeOf(pathname);
  if (scope) turnOn(scope, pathname);
}

/**
 * Keeps the feed's category or store filter and the address in step. Opening /category/fashion turns
 * the filter on, and picking another category moves to that category's address without adding a
 * history entry, as the homepage's filters always have. `ready` is false until the filter is on.
 */
export function useFeedRoute() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const scope = feedScopeOf(pathname);
  const kind = scope?.kind ?? null;
  const slug = scope?.slug ?? null;
  const active = useFilterStore((state) => (kind ? state[kind] : null));
  const appliedPath = useFilterStore((state) => state.feedPath);

  useLayoutEffect(() => {
    if (!kind || !slug) return;
    turnOn({ kind, slug }, pathname);
    // The homepage starts unfiltered unless the visitor picked something else on the way.
    return () => {
      useFilterStore.setState((state) => ({
        feedPath: null,
        [kind]: state[kind] === slug ? null : state[kind],
      }));
    };
  }, [kind, slug, pathname]);

  useEffect(() => {
    if (!kind || appliedPath !== pathname || active === slug) return;
    navigate(kind === "category" && active ? categoryHref(active) : "/", { replace: true });
  }, [active, appliedPath, kind, navigate, pathname, slug]);

  return { scope, pathname, ready: !scope || appliedPath !== null };
}
