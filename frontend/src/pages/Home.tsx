import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  useDeals,
  useCategories,
  useHomeBootstrap,
  useSavedSignals,
  useUnreadNotificationCount,
} from "@/hooks/useDeals";
import { useFilterStore } from "@/store/filterStore";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";
import { dedupeDeals } from "@/lib/dealDeduping";
import { getNextRegion, getRegionMeta } from "@/lib/regions";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import type { Category, Deal } from "@/store/filterStore";
import { FeaturedDealsCarousel } from "@/components/home/FeaturedDealsCarousel";
import { AmazonDealsSplitCarousel } from "@/components/home/AmazonDealsSplitCarousel";
import { CouponDealsCarousel } from "@/components/home/CouponDealsCarousel";
import HomeWalkthroughInline from "@/components/home/HomeWalkthroughInline";
import MyntraHeroCarousel from "@/components/home/MyntraHeroCarousel";
import GuestEntryDialog from "@/components/home/GuestEntryDialog";
import { HomeTopBar } from "@/components/home/HomeTopBar";
import { DealFeedEdgeBlur } from "@/components/home/DealFeedEdgeBlur";
import {
  SEARCH_DEBOUNCE_MS,
  DEFERRED_CATEGORY_MENU_MS,
  DEFERRED_MOBILE_FILTERS_MS,
  SEARCH_PROMPT_CYCLE_MS,
  SEARCH_PROMPTS,
  GUEST_ENTRY_SESSION_KEY,
  runWhenIdle,
} from "@/lib/homeUtils";
import { AUTH_URL } from "@/lib/api";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useHomeMobileChrome } from "@/hooks/useHomeMobileChrome";
import { useMasonryPagination } from "@/hooks/useMasonryPagination";
import { useHomeRecommendations } from "@/hooks/useHomeRecommendations";
import { useVoiceSearch } from "@/hooks/useVoiceSearch";
import { captureEvent } from "@/lib/analytics/events";
import { ListingPages } from "@/components/deals/ListingPages";
import { useDealListing } from "@/hooks/useDealListing";
import { useFeedRoute, type FeedScope } from "@/hooks/useFeedRoute";
import {
  categoryHref,
  listingDescription,
  listingHeading,
  listingPath,
  listingTitle,
  provisionalLabel,
  type DealListing,
} from "@savekaro/content/deal-listings";
import {
  HOME_INITIAL_DEALS_SLOT,
  HOME_SEED_QUERY,
  renderHomeFeedSkeleton,
  renderHomeFeedTiles,
} from "@savekaro/content/home-feed";

const FilterDialog = lazy(() => import("@/components/filters/FilterDialog"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const DealGrid = lazy(() => import("@/components/deals/DealGrid"));

// The server fills this same placeholder with the first page of deals, so the loading
// grid shows real, crawlable deal links until the masonry feed is ready.
function DealGridFallback({ deals }: { deals?: Deal[] }) {
  const html = useMemo(
    () => (deals?.length ? renderHomeFeedTiles(deals.slice(0, HOME_SEED_QUERY.limit)) : renderHomeFeedSkeleton()),
    [deals],
  );
  return <div id={HOME_INITIAL_DEALS_SLOT} dangerouslySetInnerHTML={{ __html: html }} />;
}



const HOME_META = {
  title: "SaveKaro — Best Deals, Discounts & Offers in India",
  description:
    "Find the hottest deals, discounts, and offers in India across Amazon, Myntra, electronics, fashion, gaming, and more on SaveKaro.",
  canonicalPath: "/",
};

/** The homepage, and /category/:slug and /store/:key: the same feed with that filter on. */
export function Home() {
  const { scope, pathname, ready } = useFeedRoute();
  const { listing, missing } = useDealListing(scope ? pathname : null);
  if (missing) return <NotFound />;
  return ready ? <HomeFeed scope={scope} listing={listing} /> : null;
}

function HomeFeed({ scope, listing }: { scope: FeedScope | null; listing?: DealListing<Deal> }) {
  const page = scope && {
    ...scope,
    page: 1,
    label: listing?.label ?? provisionalLabel(scope),
  };
  usePageMeta(page
    ? {
        title: listingTitle(page),
        description: listingDescription(page),
        canonicalPath: listingPath(page),
        indexable: listing?.indexable ?? null,
      }
    : HOME_META);
  const navigate = useNavigate();

  const [searchParams, setSearchParams] = useSearchParams();
  const {
    category,
    store,
    minDiscount,
    search,
    sortBy,
    region,
    toggleRegion,
    setSearch,
    setCategory,
    setSortBy,
    setMinDiscount,
    setDiscoveryPreset,
    resetFilters,
  } = useFilterStore();
  const homeMobileChromeMode = useUiStore((s) => s.homeMobileChromeMode);
  const {
    user,
    isAuthenticated,
    isLoading: isAuthLoading,
    logout,
  } = useAuthStore();
  const [filterOpen, setFilterOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(search);
  const [searchPromptIndex, setSearchPromptIndex] = useState(0);
  const searchResultsTrackedRef = useRef<string | null>(null);

  const [hasChosenGuestMode, setHasChosenGuestMode] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return false;
    }
    return window.sessionStorage.getItem(GUEST_ENTRY_SESSION_KEY) === "1";
  });
  const isGuestEntryOpen = !isAuthLoading && !isAuthenticated && !hasChosenGuestMode;
  const [shouldLoadCategories, setShouldLoadCategories] = useState(false);
  const [shouldLoadCategoryMoreMenu, setShouldLoadCategoryMoreMenu] =
    useState(false);
  const [shouldLoadMobileFilters, setShouldLoadMobileFilters] = useState(false);
  const [isFeedReady, setIsFeedReady] = useState(false);
  const [activeDiscoveryPreset, setActiveDiscoveryPreset] = useState<
    "liked" | null
  >(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return false;
    }
    return window.matchMedia("(max-width: 767px)").matches;
  });
  const [usesCompactShowcase, setUsesCompactShowcase] = useState<boolean>(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return false;
    }
    return window.matchMedia("(max-width: 1023px)").matches;
  });
  useHomeMobileChrome(isMobileViewport);
  const { data: categories } = useCategories({ enabled: shouldLoadCategories });
  const isDefaultHomeQuery =
    category === null &&
    store === null &&
    minDiscount === null &&
    search.trim() === "" &&
    sortBy === "newest";
  const {
    data: homePublicBootstrap,
    isLoading: isHomeBootstrapLoading,
    isFetching: isHomeBootstrapFetching,
  } = useHomeBootstrap({
    category,
    store,
    minDiscount,
    search,
    sortBy,
    region,
    enabled: isDefaultHomeQuery,
  });
  const { data: unreadNotificationCount = 0 } = useUnreadNotificationCount({
    enabled: isAuthenticated,
    userId: user?.id ?? null,
  });
  const { data: savedSignals = [] } = useSavedSignals({
    enabled: isAuthenticated,
    userId: user?.id ?? null,
  });
  const shouldHoldDealsQueryForBootstrap =
    isDefaultHomeQuery && isHomeBootstrapFetching;

  // Keep local input state aligned when search is reset externally (nav/pig/home buttons).
  const [previousSearch, setPreviousSearch] = useState(search);
  if (previousSearch !== search) {
    setPreviousSearch(search);
    setSearchValue(search);
  }

  useEffect(() => runWhenIdle(() => setShouldLoadCategories(true), 700), []);
  useEffect(() => runWhenIdle(() => setIsFeedReady(true), 250), []);
  useEffect(
    () =>
      runWhenIdle(
        () => setShouldLoadCategoryMoreMenu(true),
        DEFERRED_CATEGORY_MENU_MS,
      ),
    [],
  );

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return;
    }

    const mediaQuery = window.matchMedia("(max-width: 767px)");
    const handleChange = (event: MediaQueryListEvent) => {
      setIsMobileViewport(event.matches);
    };

    mediaQuery.addEventListener("change", handleChange);

    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mediaQuery = window.matchMedia("(max-width: 1023px)");
    const handleChange = (event: MediaQueryListEvent) => {
      setUsesCompactShowcase(event.matches);
    };
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || searchValue.trim().length > 0) {
      return;
    }

    const timerId = window.setTimeout(() => {
      setSearchPromptIndex((current) => (current + 1) % SEARCH_PROMPTS.length);
    }, SEARCH_PROMPT_CYCLE_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [searchValue, searchPromptIndex]);

  useEffect(() => {
    if (!isMobileViewport) {
      return;
    }

    return runWhenIdle(
      () => setShouldLoadMobileFilters(true),
      DEFERRED_MOBILE_FILTERS_MS,
    );
  }, [isMobileViewport]);

  // Links shared before categories had their own pages. The server redirects these too.
  useEffect(() => {
    const urlCategory = searchParams.get("category");
    if (!urlCategory) return;
    const rest = new URLSearchParams(searchParams);
    rest.delete("category");
    navigate({ pathname: categoryHref(encodeURIComponent(urlCategory)), search: rest.toString() }, { replace: true });
  }, [searchParams, navigate]);



  const {
    data,
    isLoading: isDealsLoading,
    isError: isDealsError,
    isFetching: isDealsFetching,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch: refetchDeals,
  } = useDeals({
    category,
    store,
    minDiscount,
    search,
    sortBy,
    region,
    retainAllPages: true,
    enabled: !shouldHoldDealsQueryForBootstrap,
    staleTime: 1000 * 60 * 2,
  });
  const isLoading =
    (isHomeBootstrapLoading && !homePublicBootstrap) || isDealsLoading;
  const isError = isDealsError;
  const refetch = refetchDeals;

  // Flatten paginated data
  const deals = useMemo(() => {
    return dedupeDeals(data?.pages.flatMap((page) => page.data) ?? []);
  }, [data]);

  const { displayDeals, hasLikedSignals } = useHomeRecommendations({
    deals,
    savedSignals,
    region,
    isAuthenticated,
    activeDiscoveryPreset,
  });

  const paginationRef = useMasonryPagination({
    deals: displayDeals,
    enabled:
      Boolean(hasNextPage) &&
      !isLoading &&
      !isError &&
      !isDealsFetching &&
      !shouldHoldDealsQueryForBootstrap,
    loadNextPage: fetchNextPage,
  });
  const feedRef = useRef<HTMLElement | null>(null);
  const attachFeed = useCallback((feed: HTMLElement | null) => {
    feedRef.current = feed;
    paginationRef(feed);
  }, [paginationRef]);

  useEffect(() => {
    const normalizedSearch = search.trim();
    if (!normalizedSearch || isLoading) return;

    const resultKey = `${normalizedSearch}:${region}:${displayDeals.length}`;
    if (searchResultsTrackedRef.current === resultKey) return;

    searchResultsTrackedRef.current = resultKey;
    captureEvent("discovery:search_results", {
      query_length: normalizedSearch.length,
      result_count: displayDeals.length,
      region,
    });
  }, [displayDeals.length, isLoading, region, search]);

  if (activeDiscoveryPreset === "liked" && !hasLikedSignals) {
    setActiveDiscoveryPreset(null);
  }

  useEffect(() => {
    const normalizedInput = searchValue.trim();
    const normalizedActiveSearch = search.trim();

    if (normalizedInput === normalizedActiveSearch) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setSearch(normalizedInput);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [searchValue, search, setSearch]);

  const handleSearchInputChange = (value: string) => {
    setSearchValue(value);

    // If an active search is cleared, reset immediately without requiring Enter.
    if (value.trim() === "" && search.trim() !== "") {
      setSearch("");
    }
  };

  const {
    isListening: isVoiceListening,
    isSupported: isVoiceSearchSupported,
    toggleListening: toggleVoiceListening,
    stopListening: stopVoiceListening,
  } = useVoiceSearch({
    value: searchValue,
    onChange: handleSearchInputChange,
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    stopVoiceListening();
    const normalizedSearch = searchValue.trim();
    setSearch(normalizedSearch);
    captureEvent("discovery:search_submit", {
      query_length: normalizedSearch.length,
      region,
      active_filter_count: [
        category !== null,
        store !== null,
        minDiscount !== null,
        sortBy !== "newest",
      ].filter(Boolean).length,
    });

    // On mobile browsers (notably iOS Safari), blur active input after submit
    // to avoid lingering keyboard/zoom state.
    if (window.matchMedia("(max-width: 767px)").matches) {
      const active = document.activeElement;
      if (active instanceof HTMLElement) {
        active.blur();
      }
    }
  };

  const clearSearchInput = () => {
    stopVoiceListening();
    handleSearchInputChange("");
  };

  const handleToggleRegion = () => {
    const nextRegion = getNextRegion(region);
    captureEvent("discovery:filter_apply", {
      filter_name: "region",
      filter_value: nextRegion,
      region: nextRegion,
    });
    toggleRegion();
  };

  const handleCategorySelect = (nextCategory: string | null) => {
    captureEvent("discovery:filter_apply", {
      filter_name: "category",
      filter_value: nextCategory ?? "all",
      region,
    });
    setCategory(nextCategory);
  };

  const handleGoogleLogin = () => {
    captureEvent("auth:google_login_start", { entry_surface: "home" });
    window.location.href = `${AUTH_URL}/api/auth/google`;
  };

  const resetToHomeDefault = () => {
    setActiveDiscoveryPreset(null);
    setSearchValue("");
    resetFilters();
    setSearchParams({}, { replace: true });
  };

  const categoriesList: Category[] = categories ?? [];
  const currentRegionMeta = getRegionMeta(region);
  const nextRegionMeta = getRegionMeta(getNextRegion(region));
  const activeSearchPrompt = SEARCH_PROMPTS[searchPromptIndex];
  const shouldShowSearchReindeer = !searchValue.trim().length;
  const shouldShowMyntraCarousel = region === "INDIA";
  const shouldWaitForShowcaseBootstrap =
    isDefaultHomeQuery && isHomeBootstrapFetching;
  const isBecauseYouLikedThis = activeDiscoveryPreset === "liked";
  const isTodayPicks =
    !isBecauseYouLikedThis && sortBy === "newest" && !minDiscount;
  const isTrendingStores = !isBecauseYouLikedThis && sortBy === "popular";
  const isBigDrops =
    !isBecauseYouLikedThis &&
    !isTrendingStores &&
    (sortBy === "discount" || (minDiscount ?? 0) >= 50);
  const activeFilterCount = [
    category !== null,
    store !== null,
    minDiscount !== null,
    sortBy !== "newest",
  ].filter(Boolean).length;

  const applyDiscoveryPreset = (
    preset: "today" | "trending" | "drops" | "liked",
  ) => {
    if (preset === "liked") {
      if (!hasLikedSignals) {
        return;
      }

      captureEvent("discovery:preset_select", { preset, region });
      setActiveDiscoveryPreset("liked");
      setSortBy("newest");
      setMinDiscount(null);
      setDiscoveryPreset("liked");
      return;
    }

    captureEvent("discovery:preset_select", { preset, region });
    setActiveDiscoveryPreset(null);

    if (preset === "today") {
      setSortBy("newest");
      setMinDiscount(null);
      setDiscoveryPreset("today");
      return;
    }
    if (preset === "trending") {
      setSortBy("popular");
      setMinDiscount(null);
      setDiscoveryPreset("trending");
      return;
    }
    setSortBy("discount");
    setMinDiscount(50);
    setDiscoveryPreset("drops");
  };

  const triggerCategoryMoreMenuLoad = () => {
    if (!shouldLoadCategoryMoreMenu) {
      setShouldLoadCategoryMoreMenu(true);
    }
  };


  return (
    <div className="min-h-screen bg-background">
      <GuestEntryDialog
        open={isGuestEntryOpen}
        onBrowseGuest={() => {
          captureEvent("entry:guest_mode_select", {
            entry_surface: "home_dialog",
          });
          window.sessionStorage.setItem(GUEST_ENTRY_SESSION_KEY, "1");
          setHasChosenGuestMode(true);
        }}
        onLogin={handleGoogleLogin}
      />

      {/* Filter Dialog */}
      {filterOpen ? (
        <Suspense fallback={null}>
          <FilterDialog open={filterOpen} onOpenChange={setFilterOpen} />
        </Suspense>
      ) : null}

      {/* Main Content */}
      <div>
        <HomeTopBar
          mobileChromeMode={homeMobileChromeMode}
          activeFilterCount={activeFilterCount}
          searchValue={searchValue}
          onSearchSubmit={handleSearch}
          onSearchInputChange={handleSearchInputChange}
          onClearSearch={clearSearchInput}
          activeSearchPrompt={activeSearchPrompt}
          searchPromptIndex={searchPromptIndex}
          shouldShowSearchReindeer={shouldShowSearchReindeer}
          isVoiceSearchSupported={isVoiceSearchSupported}
          isVoiceListening={isVoiceListening}
          onToggleVoiceSearch={toggleVoiceListening}
          isAuthenticated={isAuthenticated}
          user={user}
          unreadNotificationCount={unreadNotificationCount}
          onLogout={logout}
          onGoogleLogin={handleGoogleLogin}
          onFilterOpen={() => setFilterOpen(true)}
          onResetToHomeDefault={resetToHomeDefault}
          currentRegionMeta={currentRegionMeta}
          nextRegionMeta={nextRegionMeta}
          onToggleRegion={handleToggleRegion}
          isTodayPicks={isTodayPicks}
          isTrendingStores={isTrendingStores}
          isBigDrops={isBigDrops}
          isBecauseYouLikedThis={isBecauseYouLikedThis}
          hasLikedSignals={hasLikedSignals}
          onDiscoveryPreset={applyDiscoveryPreset}
          categories={categoriesList}
          selectedCategory={category}
          onSelectCategory={handleCategorySelect}
          shouldLoadCategoryMoreMenu={shouldLoadCategoryMoreMenu}
          onTriggerCategoryMoreMenuLoad={triggerCategoryMoreMenuLoad}
          isMobileViewport={isMobileViewport}
          shouldLoadMobileFilters={shouldLoadMobileFilters}
          onTriggerMobileFiltersLoad={() => setShouldLoadMobileFilters(true)}
        />


        {/* Main Grid */}
        <main ref={attachFeed} inert={isGuestEntryOpen} className="px-4 md:px-6 py-4 pb-24 md:pb-8">
          <h1 className="sr-only">{page ? listingHeading(page) : "Deals and offers on SaveKaro"}</h1>
          {/* Error State */}
          {isError && (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="text-7xl mb-6">😕</div>
              <h3 className="text-2xl font-semibold mb-3">
                Something went wrong
              </h3>
              <p className="text-muted-foreground mb-6">
                We couldn't load deals. Check your connection and try again.
              </p>
              <Button onClick={() => refetch()} className="rounded-full">
                Try Again
              </Button>
            </div>
          )}

          {/* Deal Grid */}
          {!isError && (
            <>
              {usesCompactShowcase ? (
                <div className="lg:hidden">
                  <HomeWalkthroughInline />
                </div>
              ) : null}

              {!usesCompactShowcase && shouldShowMyntraCarousel ? (
                <div className="mb-6 hidden lg:grid lg:grid-cols-[minmax(0,1.18fr)_360px] lg:items-stretch lg:gap-4 xl:grid-cols-[minmax(0,1.16fr)_380px] min-[1700px]:mb-12 min-[1700px]:grid-cols-[minmax(0,1.08fr)_430px] min-[1700px]:gap-5">
                  <HomeWalkthroughInline
                    unbounded
                    className="mb-0 min-[1700px]:justify-self-center min-[1700px]:max-w-[1240px]"
                  />
                  <MyntraHeroCarousel
                    region={region}
                    queryEnabled={!shouldWaitForShowcaseBootstrap}
                    loading={shouldWaitForShowcaseBootstrap}
                  />
                </div>
              ) : !usesCompactShowcase ? (
                <div className="hidden lg:block">
                  <HomeWalkthroughInline className="mb-6" />
                </div>
              ) : null}

              <AmazonDealsSplitCarousel
                region={region}
                queryEnabled={!shouldWaitForShowcaseBootstrap}
                loading={shouldWaitForShowcaseBootstrap}
              />
              {usesCompactShowcase && shouldShowMyntraCarousel ? (
                <MyntraHeroCarousel
                  region={region}
                  variant="mobile"
                  queryEnabled={!shouldWaitForShowcaseBootstrap}
                  loading={shouldWaitForShowcaseBootstrap}
                />
              ) : null}
              <FeaturedDealsCarousel
                deals={deals}
                isLoading={isLoading}
                isImagePriorityPrimary={false}
              />
              <CouponDealsCarousel deals={deals} isLoading={isLoading} />

              {isFeedReady ? (
                <Suspense fallback={<DealGridFallback deals={displayDeals} />}>
                  <DealGrid
                    deals={displayDeals}
                    isLoading={isLoading}
                    hasNextPage={hasNextPage}
                    isFetchingNextPage={isFetchingNextPage}
                  />
                </Suspense>
              ) : (
                <DealGridFallback deals={displayDeals} />
              )}

              {/* Keep the loading indicator below the grid. */}
              {hasNextPage && (
                <div className="flex justify-center py-8">
                  {isFetchingNextPage && (
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                  )}
                </div>
              )}

              {/* A category's or store's own pages. They list deals in India, unfiltered. */}
              {listing && region === listing.region && !search.trim() && minDiscount === null && sortBy === "newest" ? (
                <ListingPages listing={listing} />
              ) : null}

              {/* End of Results */}
              {!hasNextPage && deals.length > 0 && (
                <div className="text-center py-12 text-muted-foreground">
                  You've seen all the deals! 🎉
                </div>
              )}
            </>
          )}
        </main>
        {!isLoading && !isError && displayDeals.length > 0 && (
          <DealFeedEdgeBlur feedRef={feedRef} />
        )}
      </div>
    </div>
  );
}

export default Home;
