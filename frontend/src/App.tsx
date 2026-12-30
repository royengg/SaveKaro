import { PageLoading } from "@/components/layout/page-kit";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import {
  BrowserRouter,
  StaticRouter,
  Routes,
  Route,
  Outlet,
  useLocation,
} from "react-router-dom";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuthStore } from "@/store/authStore";
import FloatingCartButton from "@/components/cart/FloatingCartButton";
import Footer from "@/components/layout/Footer";
import { AnalyticsConsentBanner } from "@/components/analytics/AnalyticsConsentBanner";
import { AnalyticsIdentity } from "@/components/analytics/AnalyticsIdentity";
import { apiRetryDelay, shouldRetryApiQuery } from "@/lib/api";
import {
  getLoadedDealDetail,
  getLoadedDealListing,
  isTakingOverDocument,
  loadDealDetailRoute,
  loadDealListingRoute,
} from "@/lib/routePreload";
import { dropPrivateDealState } from "@/hooks/_dealCacheUtils";
import { isFeedPath } from "@/hooks/useFeedRoute";
import { ResetRouteMetadata } from "@/hooks/usePageMeta";
import "@/components/layout/desktop-rail.css";

import Home from "@/pages/Home"; // Eager loaded for instant LCP
const IconRail = lazy(() => import("@/components/layout/IconRail"));
import { primePublicSeeds } from "@/lib/publicSeeds";
const BottomNav = lazy(() => import("@/components/layout/BottomNav"));
const Toaster = lazy(() =>
  import("@/components/ui/sonner").then((m) => ({ default: m.Toaster })),
);
const Categories = lazy(() => import("@/pages/Categories"));
const LazyDealDetail = lazy(loadDealDetailRoute);
const LazyDealListing = lazy(loadDealListingRoute);
const SubmitDeal = lazy(() => import("@/pages/SubmitDeal"));
const Notifications = lazy(() => import("@/pages/Notifications"));
const SavedDeals = lazy(() => import("@/pages/SavedDeals"));
const Explore = lazy(() => import("@/pages/Explore"));
const AdminDashboard = lazy(() => import("@/pages/AdminDashboard"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));
const NotFound = lazy(() => import("@/pages/NotFound"));
const PriceAlerts = lazy(() => import("@/pages/PriceAlerts"));
const Settings = lazy(() => import("@/pages/Settings"));
const PrivacyPolicy = lazy(() => import("@/pages/PrivacyPolicy"));
const TermsAndConditions = lazy(() => import("@/pages/TermsAndConditions"));
const AffiliateDisclosure = lazy(() => import("@/pages/AffiliateDisclosure"));
const Guides = lazy(() => import("@/pages/Guides"));
const MyntraDeals = lazy(() => import("@/pages/MyntraDeals"));
const GuideDiscountQuality = lazy(
  () => import("@/pages/guides/GuideDiscountQuality"),
);
const GuideOffersAndCashback = lazy(
  () => import("@/pages/guides/GuideOffersAndCashback"),
);
const GuideFashionStoresIndia = lazy(
  () => import("@/pages/guides/GuideFashionStoresIndia"),
);
const About = lazy(() => import("@/pages/About"));
const Contact = lazy(() => import("@/pages/Contact"));
const HowSaveKaroWorks = lazy(() => import("@/pages/HowSaveKaroWorks"));
const GuideSaveKaroVsDesiDime = lazy(() => import("@/pages/guides/GuideSaveKaroVsDesiDime"));
const HowSaveKaroVerifiesDeals = lazy(
  () => import("@/pages/HowSaveKaroVerifiesDeals"),
);
const Cart = lazy(() => import("@/pages/Cart"));
const AuthCallback = lazy(() =>
  import("@/pages/AuthCallback").then((m) => ({ default: m.AuthCallback })),
);
const AuthError = lazy(() =>
  import("@/pages/AuthCallback").then((m) => ({ default: m.AuthError })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      retry: shouldRetryApiQuery,
      retryDelay: apiRetryDelay,
    },
  },
});
primePublicSeeds(queryClient);

/**
 * A page that is already loaded renders at once. lazy() would show its loading state first, which
 * on a direct visit would replace the server's content with a spinner.
 */
function DealDetail() {
  const [Page] = useState(() => getLoadedDealDetail() ?? LazyDealDetail);
  return <Page />;
}

function DealListing() {
  const [Page] = useState(() => getLoadedDealListing() ?? LazyDealListing);
  return <Page />;
}

function AuthInitializer({ children }: { children: React.ReactNode }) {
  const bootstrapAuth = useAuthStore((state) => state.bootstrapAuth);
  const authIdentity = useAuthStore((state) => state.user?.id ?? null);
  const activeQueryClient = useQueryClient();
  const previousIdentity = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    void bootstrapAuth();
  }, [bootstrapAuth]);

  useEffect(() => {
    const clearPrivateCache = () => {
      [
        "homeUserSummary",
        "unreadNotificationCount",
        "savedSignals",
        "savedDeals",
        "notifications",
        "userStats",
        "preferences",
        "alerts",
        "deals",
      ].forEach((key) => activeQueryClient.removeQueries({ queryKey: [key] }));
      void dropPrivateDealState(activeQueryClient);
    };
    window.addEventListener("savekaro:auth-cleared", clearPrivateCache);
    return () => window.removeEventListener("savekaro:auth-cleared", clearPrivateCache);
  }, [activeQueryClient]);

  useEffect(() => {
    if (previousIdentity.current === undefined) {
      previousIdentity.current = authIdentity;
      return;
    }
    if (previousIdentity.current === authIdentity) return;

    previousIdentity.current = authIdentity;
    activeQueryClient.removeQueries({ queryKey: ["deals"] });
    void dropPrivateDealState(activeQueryClient);
  }, [activeQueryClient, authIdentity]);

  return <>{children}</>;
}

function ScrollToTopOnRouteChange() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) return;
    // Ensure every route starts at top across desktop + mobile browsers.
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [pathname, hash]);

  return null;
}

/** Loads beside the page. If its script never arrives, the page stays. */
function OptionalChunk({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary fallback={<></>}>
      <Suspense fallback={null}>{children}</Suspense>
    </ErrorBoundary>
  );
}

/** Global layout: IconRail on desktop, BottomNav on mobile */
function AppLayout({ prerendering }: { prerendering: boolean }) {
  const location = useLocation();

  const isExplore = location.pathname === "/explore";
  const isShoppingGuide = location.pathname === "/guides" ||
    location.pathname.startsWith("/guides/") ||
    ["/myntra-deals", "/how-savekaro-works", "/how-savekaro-verifies-deals"].includes(location.pathname);
  const isPrivateAnalyticsRoute = [
    "/settings",
    "/notifications",
    "/alerts",
    "/submit",
    "/saved",
    "/admin",
  ].some((path) => location.pathname.startsWith(path));
  const needsFixedSafeStage = isExplore || isFeedPath(location.pathname);
  // Entrance animations start transparent. The page that replaces the server's HTML skips its
  // entrance, so the deal does not blink out. "default" is the key of the first history entry.
  const continuesDocument = location.key === "default" && isTakingOverDocument();
  const routeStage = (
    <div
      // One feed under every category and store address, so changing the filter does not remount it.
      key={isFeedPath(location.pathname) ? "feed" : location.pathname}
      style={continuesDocument ? { animation: "none" } : undefined}
      className={`${needsFixedSafeStage ? "route-stage-fixed-safe" : "route-stage"}${isPrivateAnalyticsRoute ? " ph-no-capture" : ""}`}
    >
      <Outlet />
    </div>
  );

  if (isExplore) {
    return routeStage;
  }

  return (
    <div className="app-layout">
      {!prerendering && (
        <OptionalChunk>
          <IconRail />
        </OptionalChunk>
      )}
      <div className="app-layout-content pb-20 md:pb-0">
        {routeStage}
        <Footer />
      </div>
      {!prerendering && (
        <>
          {!isShoppingGuide && <FloatingCartButton />}
          <OptionalChunk>
            <BottomNav />
          </OptionalChunk>
        </>
      )}
    </div>
  );
}

function AppRouter({ children, prerenderPath }: { children: ReactNode; prerenderPath?: string }) {
  return prerenderPath === undefined
    ? <BrowserRouter>{children}</BrowserRouter>
    : <StaticRouter location={prerenderPath}>{children}</StaticRouter>;
}

function App({ prerenderPath }: { prerenderPath?: string } = {}) {
  const prerendering = prerenderPath !== undefined;

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AppRouter prerenderPath={prerenderPath}>
          <ResetRouteMetadata />
          <ScrollToTopOnRouteChange />
          <AnalyticsIdentity />
          <AnalyticsConsentBanner />
          <AuthInitializer>
            <Suspense
              fallback={<PageLoading />}
            >
              <Routes>
                {/* All pages wrapped in AppLayout (IconRail + BottomNav) */}
                <Route element={<AppLayout prerendering={prerendering} />}>
                  {/* Public routes */}
                  <Route path="/" element={<Home />} />
                  <Route path="/explore" element={<Explore />} />
                  <Route path="/categories" element={<Categories />} />
                  <Route path="/category/:slug" element={<Home />} />
                  <Route path="/store/:key" element={<Home />} />
                  <Route path="/deals/*" element={<DealListing />} />
                  <Route path="/category/:slug/*" element={<DealListing />} />
                  <Route path="/store/:key/*" element={<DealListing />} />
                  <Route path="/deal/:id" element={<DealDetail />} />
                  <Route path="/leaderboard" element={<Leaderboard />} />
                  <Route path="/cart" element={<Cart />} />
                  <Route path="/guides" element={<Guides />} />
                  <Route path="/myntra-deals" element={<MyntraDeals />} />
                  <Route path="/guides/savekaro-vs-desidime" element={<GuideSaveKaroVsDesiDime />} />
                  <Route
                    path="/guides/how-to-tell-if-a-discount-is-actually-good"
                    element={<GuideDiscountQuality />}
                  />
                  <Route
                    path="/guides/how-to-compare-coupons-bank-offers-and-cashback"
                    element={<GuideOffersAndCashback />}
                  />
                  <Route
                    path="/guides/best-fashion-deal-stores-in-india"
                    element={<GuideFashionStoresIndia />}
                  />
                  <Route path="/about" element={<About />} />
                  <Route path="/contact" element={<Contact />} />
                  <Route
                    path="/how-savekaro-works"
                    element={<HowSaveKaroWorks />}
                  />
                  <Route
                    path="/how-savekaro-verifies-deals"
                    element={<HowSaveKaroVerifiesDeals />}
                  />
                  <Route path="/privacy-policy" element={<PrivacyPolicy />} />
                  <Route
                    path="/terms-and-conditions"
                    element={<TermsAndConditions />}
                  />
                  <Route
                    path="/affiliate-disclosure"
                    element={<AffiliateDisclosure />}
                  />
                  <Route path="/disclaimer" element={<AffiliateDisclosure />} />

                  {/* Protected routes (require auth) */}
                  <Route
                    path="/submit"
                    element={
                      <ProtectedRoute>
                        <SubmitDeal />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/notifications"
                    element={
                      <ProtectedRoute>
                        <Notifications />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/saved"
                    element={
                      <ProtectedRoute>
                        <SavedDeals />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/alerts"
                    element={
                      <ProtectedRoute>
                        <PriceAlerts />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute>
                        <AdminDashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <Settings />
                      </ProtectedRoute>
                    }
                  />

                  {/* 404 catch-all */}
                  <Route path="*" element={<NotFound />} />
                </Route>

                {/* Auth routes outside layout (no nav needed) */}
                <Route
                  path="/auth/callback"
                  element={
                    <div className="route-stage ph-no-capture">
                      <AuthCallback />
                    </div>
                  }
                />
                <Route
                  path="/auth/error"
                  element={
                    <div className="route-stage ph-no-capture">
                      <AuthError />
                    </div>
                  }
                />
              </Routes>
            </Suspense>
          </AuthInitializer>
        </AppRouter>
        {!prerendering && (
          <OptionalChunk>
            <Toaster position="bottom-right" richColors />
          </OptionalChunk>
        )}
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
