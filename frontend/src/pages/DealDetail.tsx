import { useDealImage } from "@/hooks/useDealImage";
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useInView } from "react-intersection-observer";
import { useQuery } from "@tanstack/react-query";
import {
  Clock,
  ExternalLink,
  LineChart,
  SearchX,
  Store,
  Tag,
  TriangleAlert,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useDeal,
  useDealPriceHistory,
  useVoteDeal,
  useSaveDeal,
  useTrackClick,
} from "@/hooks/useDeals";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { useDealCartStore } from "@/store/dealCartStore";
import { useUiStore } from "@/store/uiStore";
import { toast } from "sonner";
import { PageShell } from "@/components/layout/PageShell";
import { EmptyState } from "@/components/layout/page-kit";
import AffiliateDisclosureNote from "@/components/legal/AffiliateDisclosureNote";
import CommentsSection from "@/components/deals/CommentsSection";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { clearProvisionalNoindex, usePageMeta } from "@/hooks/usePageMeta";
import { dealMetaDescription, dealPageTitle } from "@savekaro/content/deal-seo";
import { DealActionButtons } from "@/components/deals/DealActionButtons";
import { MobilePurchaseCta } from "@/components/deals/MobilePurchaseCta";
import {
  createDescriptionPreview,
  renderLinkedDescription,
} from "@/components/deals/DealDescriptionUtils";
import { captureEvent, getDealEventProperties } from "@/lib/analytics/events";
import "@/components/deals/deal-detail.css";

const PriceHistoryChart = lazy(
  () => import("@/components/deals/PriceHistoryChart"),
);

interface UserBadge {
  id: string;
  badge: {
    name: string;
    icon: string;
  };
}

import { getCurrencySymbol } from "@/lib/currency";
import { formatTimeAgo } from "@/lib/time";

/** A store or category label, linked when it has a page of deals. */
function LabelChip({ to, children }: { to?: string | null; children: ReactNode }) {
  return to ? <Link to={to} className="page-chip">{children}</Link> : <span className="page-chip">{children}</span>;
}

export default function DealDetail() {
  const { id } = useParams<{ id: string }>();
  const { deal, state, failed, isPaused, isFetching, refetch } = useDeal(id || "");
  const { imageUrl, onImageError } = useDealImage(deal);
  // Shared with the server-rendered document so both agree on metadata. Indexing needs merchant
  // checks and price history, so the API sends the server's decision instead.
  const seoDeal = deal ?? null;
  usePageMeta({
    title: seoDeal ? dealPageTitle(seoDeal) : "Deal not found",
    description: seoDeal
      ? dealMetaDescription(seoDeal)
      : "This deal may have been removed or the link is incorrect.",
    canonicalPath: id ? `/deal/${encodeURIComponent(id)}` : "/deal",
    type: "article",
    image: deal?.imageUrl,
    enabled: state === "ready" || state === "missing",
    // A deal from a list does not carry the server's decision.
    indexable: seoDeal ? seoDeal.searchIndexable ?? null : false,
  });
  const undecided = state === "unavailable" || (failed && seoDeal?.searchIndexable === undefined);
  useEffect(() => {
    if (undecided && state !== "missing") clearProvisionalNoindex();
  }, [state, undecided]);
  const { ref: secondaryContentRef, inView: shouldLoadSecondaryContent } =
    useInView({
      rootMargin: "500px 0px",
      threshold: 0,
      triggerOnce: true,
    });
  const { ref: mobilePurchaseCtaHideRef, inView: shouldHideMobilePurchaseCta } =
    useInView({
      rootMargin: "0px 0px -168px 0px",
      threshold: 0,
    });
  const { isAuthenticated } = useAuthStore();
  const isMobileNavMenuOpen = useUiStore((state) => state.isMobileNavMenuOpen);
  const voteMutation = useVoteDeal();
  const saveMutation = useSaveDeal();
  const trackClick = useTrackClick();
  const cartItems = useDealCartStore((state) => state.items);
  const toggleCartDeal = useDealCartStore((state) => state.toggleDeal);
  const { data: priceHistory = [], isLoading: isPriceHistoryLoading } =
    useDealPriceHistory(id || "", {
      enabled: !!id && shouldLoadSecondaryContent,
      limit: 30,
    });

  const { data: submitterBadges = [] } = useQuery({
    queryKey: ["userBadges", deal?.submittedBy?.id ?? null],
    queryFn: async ({ signal }) => {
      const response = (await api.getUserBadges(
        deal!.submittedBy!.id,
        signal,
      )) as { success: boolean; data: UserBadge[] };
      return response.data;
    },
    enabled: Boolean(deal?.submittedBy?.id),
    staleTime: 1000 * 60 * 10,
  });
  const [isDescriptionExpanded, setIsDescriptionExpanded] = useState(false);
  const viewedDealIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!deal || viewedDealIdRef.current === deal.id) return;
    viewedDealIdRef.current = deal.id;
    captureEvent(
      "deal:detail_view",
      getDealEventProperties(deal, "deal_detail"),
    );
  }, [deal]);

  const handleVote = () => {
    if (!isAuthenticated) {
      toast.error("Please sign in to vote");
      return;
    }

    const currentVote = deal!.userUpvote ?? null;
    const newValue = currentVote === 1 ? 0 : 1;

    voteMutation.mutate({ id: deal!.id, value: newValue as 1 | 0 });
  };

  const handleSave = () => {
    if (!isAuthenticated) {
      toast.error("Please sign in to save deals");
      return;
    }

    saveMutation.mutate(deal!.id);
  };

  const isSaved = !!deal?.userSaved;
  const isInCart = !!deal && cartItems.some((item) => item.id === deal.id);

  const handleCartToggle = () => {
    const added = toggleCartDeal(deal!);
    captureEvent("cart:item_change", {
      ...getDealEventProperties(deal!, "deal_detail"),
      action: added ? "add" : "remove",
      cart_item_count: useDealCartStore.getState().items.length,
    });
  };

  const handleVisitStore = () => {
    captureEvent(
      "deal:merchant_click_intent",
      getDealEventProperties(deal!, "deal_detail"),
    );
    trackClick.mutate(deal!.id);
  };

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    captureEvent("deal:share", {
      ...getDealEventProperties(deal!, "deal_detail"),
      share_method: "clipboard",
    });
    toast.success("Link copied to clipboard!");
  };

  if (state === "loading") {
    return (
      <PageShell width="wide">
        <div className="deal-layout" role="status" aria-label="Loading deal">
          <Skeleton className="deal-media rounded-[20px]" />
          <div className="deal-summary page-panel space-y-4 p-5 md:p-6">
            <Skeleton className="h-6 w-2/3 rounded-full" />
            <Skeleton className="h-16 w-full rounded-xl" />
            <Skeleton className="h-9 w-2/5 rounded-xl" />
            <Skeleton className="h-11 w-full rounded-lg" />
            <Skeleton className="h-[60px] w-full rounded-[14px]" />
          </div>
          <Skeleton className="h-64 rounded-[20px]" />
        </div>
      </PageShell>
    );
  }

  if (state === "unavailable") {
    return (
      <PageShell>
        <EmptyState
          as="h1"
          role="alert"
          icon={TriangleAlert}
          accent="today"
          title="This deal didn’t load"
          body={isPaused
            ? "You seem to be offline. The deal will load when you reconnect."
            : "SaveKaro couldn’t load this deal just now. Try again in a moment."}
          action={
            <button type="button" className="deal-action" disabled={isFetching} onClick={() => void refetch()}>
              Try again
            </button>
          }
        />
      </PageShell>
    );
  }

  if (state === "missing" || !deal) {
    return (
      <PageShell>
        <EmptyState
          as="h1"
          icon={SearchX}
          accent="trending"
          title="Deal not found"
          body="This deal may have been removed or the link is incorrect."
          action={<Link to="/" className="deal-action">Browse deals</Link>}
        />
      </PageShell>
    );
  }

  const dealPrice = deal.dealPrice ? parseFloat(deal.dealPrice) : null;
  const originalPrice = deal.originalPrice
    ? parseFloat(deal.originalPrice)
    : null;
  const locale = deal.currency === "INR" ? "en-IN" : "en-US";

  const formatMoney = (value: number | null) => {
    if (value === null || Number.isNaN(value)) return "N/A";
    return `${getCurrencySymbol(deal.currency)}${value.toLocaleString(locale)}`;
  };

  const fullDescription = deal.description?.trim() || "";
  const hasLongDescription = fullDescription.length > 360;
  const visibleDescription =
    hasLongDescription && !isDescriptionExpanded
      ? createDescriptionPreview(fullDescription, 360)
      : fullDescription;
  const storeUrl = deal.affiliateUrl ?? deal.productUrl;
  const savings =
    originalPrice && dealPrice && originalPrice > dealPrice ? originalPrice - dealPrice : null;

  return (
    <PageShell width="wide">
      <div className="deal-layout">
        <div className="deal-media page-panel" data-empty={imageUrl ? undefined : ""}>
          {imageUrl ? (
            <img src={imageUrl} onError={onImageError} alt={deal.title} decoding="async" />
          ) : (
            <Tag className="h-12 w-12 text-muted-foreground/40" strokeWidth={1.5} aria-hidden="true" />
          )}
        </div>

        <section className="deal-summary page-panel p-5 md:p-6">
          <div className="flex flex-wrap gap-1.5">
            {deal.store ? <LabelChip to={deal.storePath}><Store />{deal.store}</LabelChip> : null}
            <LabelChip to={deal.categoryPath}><Tag />{deal.category.name}</LabelChip>
            <span className="page-chip"><Clock />{formatTimeAgo(deal.createdAt)}</span>
          </div>

          <h1 className="mt-4 text-[1.375rem] font-semibold leading-[1.25] tracking-[-0.025em] text-pretty [overflow-wrap:anywhere] md:text-2xl md:leading-[1.25]">
            {deal.title}
          </h1>

          <div className="mt-4 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 tabular-nums">
            {dealPrice ? (
              <span className="text-[2rem] font-bold leading-none tracking-[-0.035em]">{formatMoney(dealPrice)}</span>
            ) : (
              <span className="text-lg font-semibold">Check store pricing</span>
            )}
            {originalPrice && originalPrice > (dealPrice ?? 0) ? (
              <span className="text-base text-muted-foreground line-through">{formatMoney(originalPrice)}</span>
            ) : null}
          </div>
          {savings || (deal.discountPercent ?? 0) > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {deal.discountPercent ? (
                <span className="page-chip font-semibold" data-tint="green">{deal.discountPercent}% off</span>
              ) : null}
              {savings ? <span className="page-chip" data-tint="green">Save {formatMoney(savings)}</span> : null}
            </div>
          ) : null}

          <div className="mt-5 space-y-3">
            {/* Below lg the floating button does this job. */}
            <a href={storeUrl} target="_blank" rel="noopener noreferrer" onClick={handleVisitStore} className="deal-action w-full max-lg:hidden!">
              Visit Store
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
            <DealActionButtons
              upvoteCount={deal.upvoteCount}
              userUpvote={deal.userUpvote}
              isSaved={isSaved}
              isInCart={isInCart}
              onVote={handleVote}
              onSave={handleSave}
              onCartToggle={handleCartToggle}
              onShare={handleShare}
            />
            <AffiliateDisclosureNote compact />
          </div>

          {deal.submittedBy ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4 text-sm text-muted-foreground">
              Submitted by
              {deal.submittedBy.avatarUrl ? (
                <img src={deal.submittedBy.avatarUrl} alt="" className="h-6 w-6 rounded-full" />
              ) : null}
              <span className="font-medium text-foreground">{deal.submittedBy.name || "Anonymous"}</span>
              {submitterBadges.map(({ id: badgeId, badge }) => (
                <span key={badgeId} role="img" aria-label={badge.name} title={badge.name}>{badge.icon}</span>
              ))}
            </div>
          ) : null}
        </section>

        <div className="min-w-0 space-y-4 lg:space-y-5">
          {fullDescription ? (
            <section className="page-panel p-5 md:p-6">
              <h2 className="sr-only">Description</h2>
              <div className="max-w-[68ch] text-[0.9375rem] leading-[1.65] text-foreground/80 [overflow-wrap:anywhere]">
                {renderLinkedDescription(visibleDescription)}
              </div>
              {hasLongDescription ? (
                <button
                  type="button"
                  aria-expanded={isDescriptionExpanded}
                  onClick={() => setIsDescriptionExpanded((current) => !current)}
                  className="mt-1 min-h-10 rounded text-sm font-medium underline-offset-4 hover:underline"
                >
                  {isDescriptionExpanded ? "Show less" : "Show more"}
                </button>
              ) : null}
            </section>
          ) : null}

          <section ref={secondaryContentRef} id="price-history" className="page-panel p-5 md:p-6">
            <h2 className="mb-4 text-base font-semibold tracking-[-0.015em]">Price history</h2>
            {!shouldLoadSecondaryContent || isPriceHistoryLoading ? (
              <Skeleton className="h-64 w-full rounded-xl" />
            ) : priceHistory.length > 0 ? (
              <ErrorBoundary fallback={<p className="text-sm text-muted-foreground">The price chart didn’t load.</p>}>
                <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
                  <PriceHistoryChart data={priceHistory} currency={deal.currency} />
                </Suspense>
              </ErrorBoundary>
            ) : (
              <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <LineChart className="h-4 w-4" aria-hidden="true" />
                No tracked prices yet
              </p>
            )}
          </section>

          <section className="ph-no-capture page-panel p-5 md:p-6" id="comments">
            {shouldLoadSecondaryContent ? (
              <CommentsSection dealId={deal.id} />
            ) : (
              <Skeleton className="h-40 w-full rounded-xl" />
            )}
          </section>
        </div>
      </div>
      <div ref={mobilePurchaseCtaHideRef} aria-hidden="true" className="h-px w-full" />

      <MobilePurchaseCta
        href={storeUrl}
        onClick={handleVisitStore}
        hidden={isMobileNavMenuOpen || shouldHideMobilePurchaseCta}
      />
    </PageShell>
  );
}
