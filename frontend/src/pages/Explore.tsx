import { useDealImage } from "@/hooks/useDealImage";
import { useState, useEffect, useCallback, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowBigUp, Bookmark, ChevronDown, ChevronUp, Clock, Compass, ExternalLink, Tag, X } from "lucide-react";
import {
  useDeals,
  useSaveDeal,
  useVoteDeal,
  useTrackClick,
} from "@/hooks/useDeals";
import { useAuthStore } from "@/store/authStore";
import { useFilterStore, type Deal } from "@/store/filterStore";
import { toast } from "sonner";
import { EmptyState, PageLoading } from "@/components/layout/page-kit";
import "./explore.css";
import AffiliateDisclosureNote from "@/components/legal/AffiliateDisclosureNote";
import { usePageMeta } from "@/hooks/usePageMeta";

import { getCurrencySymbol } from "@/lib/currency";
import { formatTimeAgo } from "@/lib/time";
import { captureEvent, getDealEventProperties } from "@/lib/analytics/events";

function shuffleArray<T>(array: T[]): T[] {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

const POOL_SIZE = 30;
const PRELOAD_THRESHOLD = 5;
type ExploreInputMethod =
  | "touch"
  | "wheel"
  | "keyboard"
  | "button"
  | "unknown";

// A single full-screen deal card — renders the deal content
function DealCard({
  deal,
  isSaved,
  isVoted,
  voteCount,
  onSave,
  onVote,
  onVisitStore,
}: {
  deal: Deal;
  isSaved: boolean;
  isVoted: boolean;
  voteCount: number;
  onSave: () => void;
  onVote: () => void;
  onVisitStore: () => void;
}) {
  const { imageUrl, onImageError } = useDealImage(deal);
  const displayTitle = deal.cleanTitle || deal.title;
  const categoryLabel = deal.category?.name?.trim() || "Other";
  const normalizedStoreLabel = deal.store?.trim() || "";
  const hasMeaningfulStoreLabel =
    normalizedStoreLabel.length > 0 &&
    !["other", "unknown", "n/a", "na", "null", "undefined", "-"].includes(
      normalizedStoreLabel.toLowerCase(),
    );
  const showStoreBadge =
    hasMeaningfulStoreLabel && categoryLabel.toLowerCase() !== "other";

  const currencySymbol = getCurrencySymbol(deal.currency);
  const formatPrice = (value: string) =>
    `${currencySymbol}${parseFloat(value).toLocaleString(deal.currency === "INR" ? "en-IN" : "en-US")}`;

  return (
    <article className="explore-card">
      {imageUrl ? <img src={imageUrl} alt="" aria-hidden="true" className="explore-backdrop" decoding="async" /> : null}

      <div className="explore-media" data-empty={imageUrl ? undefined : ""}>
        {imageUrl ? (
          <img src={imageUrl} onError={onImageError} alt={deal.title} loading="eager" decoding="async" draggable={false} />
        ) : (
          <Tag className="h-14 w-14 text-white/35" strokeWidth={1.5} aria-hidden="true" />
        )}
      </div>

      <div className="explore-copy">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="explore-chip">{showStoreBadge ? normalizedStoreLabel : categoryLabel}</span>
          <span className="explore-chip"><Clock aria-hidden="true" />{formatTimeAgo(deal.createdAt)}</span>
          <span className="explore-chip" aria-label={`${voteCount} votes`}><ArrowBigUp aria-hidden="true" />{voteCount}</span>
        </div>

        <h1 className="explore-title">
          <Link
            to={`/deal/${deal.id}`}
            onClick={() => captureEvent("deal:detail_open", getDealEventProperties(deal, "explore"))}
            className="rounded focus-visible:outline-2 focus-visible:outline-white"
          >
            {displayTitle}
          </Link>
        </h1>

        <div className="explore-price">
          {deal.dealPrice ? (
            <span className="text-[2rem] font-bold leading-none tracking-[-0.035em] md:text-[2.5rem]">{formatPrice(deal.dealPrice)}</span>
          ) : null}
          {deal.originalPrice ? (
            <span className="text-base text-white/60 line-through md:text-lg">{formatPrice(deal.originalPrice)}</span>
          ) : null}
          {deal.discountPercent && deal.discountPercent >= 10 ? (
            <span className="text-base font-semibold text-emerald-300">{deal.discountPercent}% off</span>
          ) : null}
        </div>

        <div className="explore-actions">
          <button type="button" className="deal-action" onClick={onVisitStore}>
            Visit Store
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="explore-button"
            data-active={isVoted || undefined}
            onClick={onVote}
            title={isVoted ? "Remove vote" : "Upvote deal"}
            aria-label={isVoted ? "Remove vote" : "Upvote deal"}
          >
            <ArrowBigUp />
          </button>
          <button
            type="button"
            className="explore-button"
            data-active={isSaved || undefined}
            onClick={onSave}
            title={isSaved ? "Unsave deal" : "Save deal"}
            aria-label={isSaved ? "Unsave deal" : "Save deal"}
          >
            <Bookmark />
          </button>
        </div>
        <AffiliateDisclosureNote compact tone="inverse" />
      </div>
      <p className="explore-hint"><ChevronUp className="h-4 w-4" aria-hidden="true" />Swipe up for next</p>
    </article>
  );
}

export function Explore() {
  usePageMeta({
    title: "Explore Deals",
    description:
      "Browse SaveKaro's immersive explore feed to scan deals quickly, open details, and jump to the original store listing.",
  });

  const navigate = useNavigate();
  const { region } = useFilterStore();
  const { isAuthenticated } = useAuthStore();
  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayQueue, setDisplayQueue] = useState<Deal[]>([]);
  const [savedDeals, setSavedDeals] = useState<Set<string>>(new Set());
  const [voteByDeal, setVoteByDeal] = useState<Record<string, 1 | null>>({});
  const [voteCountByDeal, setVoteCountByDeal] = useState<Record<string, number>>(
    {},
  );

  // Animation state: null=idle, "next"=scrolling to next, "prev"=scrolling to prev
  const [animating, setAnimating] = useState<"next" | "prev" | null>(null);
  const isScrolling = useRef(false);
  const scrollTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Touch tracking
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [touchDelta, setTouchDelta] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const queuedDealIds = useRef(new Set<string>());
  const queueRegion = useRef(region);

  const { data, fetchNextPage, hasNextPage, isLoading, isFetchingNextPage } =
    useDeals({
      sortBy: "newest",
      region,
      limit: POOL_SIZE,
      staleTime: 1000 * 60 * 2,
      gcTime: 1000 * 60 * 10,
      refetchOnWindowFocus: false,
    });

  const saveMutation = useSaveDeal();
  const voteMutation = useVoteDeal();
  const trackClick = useTrackClick();

  // Process new pages into the shuffled display queue
  useEffect(() => {
    const regionChanged = queueRegion.current !== region;
    if (regionChanged) {
      queueRegion.current = region;
      queuedDealIds.current.clear();
      setCurrentIndex(0);
      setDisplayQueue([]);
    }

    if (!data?.pages) return;

    const newDeals = data.pages
      .flatMap((page) => page.data)
      .filter((deal) => {
        if (queuedDealIds.current.has(deal.id)) return false;
        queuedDealIds.current.add(deal.id);
        return true;
      });

    if (newDeals.length === 0) return;

    const shuffled = shuffleArray(newDeals);
    setDisplayQueue((previous) =>
      regionChanged ? shuffled : [...previous, ...shuffled],
    );
  }, [data?.pages, region]);

  // Preload next pool when approaching the end of current pool
  useEffect(() => {
    if (
      displayQueue.length > 0 &&
      currentIndex >= displayQueue.length - PRELOAD_THRESHOLD &&
      hasNextPage &&
      !isFetchingNextPage
    ) {
      fetchNextPage();
    }
  }, [currentIndex, displayQueue.length, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const currentDeal = displayQueue[currentIndex];
  const nextDeal = displayQueue[currentIndex + 1];
  const prevDeal = displayQueue[currentIndex - 1];

  useEffect(() => {
    if (!currentDeal) return;
    captureEvent("deal:impression", {
      ...getDealEventProperties(currentDeal, "explore"),
      position: currentIndex,
    });
  }, [currentDeal, currentIndex]);

  const getDealVote = useCallback(
    (deal: Deal): 1 | null => {
      if (Object.prototype.hasOwnProperty.call(voteByDeal, deal.id)) {
        return voteByDeal[deal.id] ?? null;
      }
      return deal.userUpvote === 1 ? 1 : null;
    },
    [voteByDeal],
  );

  const getDealVoteCount = useCallback(
    (deal: Deal): number => {
      if (Object.prototype.hasOwnProperty.call(voteCountByDeal, deal.id)) {
        return voteCountByDeal[deal.id] ?? 0;
      }
      return deal.upvoteCount ?? 0;
    },
    [voteCountByDeal],
  );

  const lockScroll = useCallback(() => {
    if (isScrolling.current) return false;
    isScrolling.current = true;
    if (scrollTimeout.current) clearTimeout(scrollTimeout.current);
    scrollTimeout.current = setTimeout(() => {
      isScrolling.current = false;
    }, 500);
    return true;
  }, []);

  const goToNext = useCallback((inputMethod: ExploreInputMethod = "unknown") => {
    if (currentIndex >= displayQueue.length - 1) {
      // At the end of the queue
      if (hasNextPage && !isFetchingNextPage) {
        fetchNextPage();
      }
      return;
    }
    if (!lockScroll()) return;
    if (currentDeal) {
      captureEvent("explore:deal_advance", {
        ...getDealEventProperties(currentDeal, "explore"),
        direction: "next",
        input_method: inputMethod,
        position: currentIndex,
      });
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCurrentIndex((prev) => prev + 1);
      return;
    }
    setAnimating("next");
    setTimeout(() => {
      setCurrentIndex((prev) => prev + 1);
      setAnimating(null);
    }, 350);
  }, [
    currentIndex,
    displayQueue.length,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    lockScroll,
    currentDeal,
  ]);

  const goToPrevious = useCallback((inputMethod: ExploreInputMethod = "unknown") => {
    if (currentIndex <= 0) return;
    if (!lockScroll()) return;
    if (currentDeal) {
      captureEvent("explore:deal_advance", {
        ...getDealEventProperties(currentDeal, "explore"),
        direction: "previous",
        input_method: inputMethod,
        position: currentIndex,
      });
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setCurrentIndex((prev) => prev - 1);
      return;
    }
    setAnimating("prev");
    setTimeout(() => {
      setCurrentIndex((prev) => prev - 1);
      setAnimating(null);
    }, 350);
  }, [currentDeal, currentIndex, lockScroll]);

  const handleSave = useCallback(() => {
    if (!currentDeal) return;
    if (!isAuthenticated) {
      toast.error("Please sign in to save deals");
      return;
    }
    const isSaved = savedDeals.has(currentDeal.id);
    if (isSaved) {
      setSavedDeals((prev) => {
        const next = new Set(prev);
        next.delete(currentDeal.id);
        return next;
      });
    } else {
      setSavedDeals((prev) => new Set(prev).add(currentDeal.id));
    }
    saveMutation.mutate(currentDeal.id);
  }, [currentDeal, isAuthenticated, savedDeals, saveMutation]);

  const handleVote = useCallback(() => {
    if (!currentDeal) return;
    if (!isAuthenticated) {
      toast.error("Please sign in to vote");
      return;
    }

    const previousVote = getDealVote(currentDeal);
    const previousCount = getDealVoteCount(currentDeal);
    const nextValue: 1 | 0 = previousVote === 1 ? 0 : 1;
    const nextVote: 1 | null = nextValue === 1 ? 1 : null;
    const nextCount = Math.max(0, previousCount + (nextValue === 1 ? 1 : -1));

    setVoteByDeal((prev) => ({
      ...prev,
      [currentDeal.id]: nextVote,
    }));
    setVoteCountByDeal((prev) => ({
      ...prev,
      [currentDeal.id]: nextCount,
    }));

    voteMutation.mutate(
      { id: currentDeal.id, value: nextValue },
      {
        onError: () => {
          setVoteByDeal((prev) => ({
            ...prev,
            [currentDeal.id]: previousVote,
          }));
          setVoteCountByDeal((prev) => ({
            ...prev,
            [currentDeal.id]: previousCount,
          }));
          toast.error("Failed to update vote");
        },
      },
    );

    toast.success(nextValue === 1 ? "Voted!" : "Vote removed");
  }, [
    currentDeal,
    getDealVote,
    getDealVoteCount,
    isAuthenticated,
    voteMutation,
  ]);

  const handleVisitStore = useCallback(() => {
    if (currentDeal) {
      captureEvent(
        "deal:merchant_click_intent",
        getDealEventProperties(currentDeal, "explore"),
      );
      trackClick.mutate(currentDeal.id);
      window.open(currentDeal.affiliateUrl ?? currentDeal.productUrl, "_blank");
    }
  }, [currentDeal, trackClick]);

  // Touch handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    setTouchStart({ x: e.touches[0].clientX, y: e.touches[0].clientY });
    setTouchDelta({ x: 0, y: 0 });
    setIsDragging(false);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStart || animating) return;
    const deltaX = e.touches[0].clientX - touchStart.x;
    const deltaY = e.touches[0].clientY - touchStart.y;
    setTouchDelta({ x: deltaX, y: deltaY });
    if (Math.abs(deltaY) > 10 || Math.abs(deltaX) > 10) setIsDragging(true);
  };

  const handleTouchEnd = () => {
    if (!touchStart) return;
    const threshold = 60;
    if (Math.abs(touchDelta.y) > Math.abs(touchDelta.x)) {
      if (touchDelta.y < -threshold) goToNext("touch");
      else if (touchDelta.y > threshold) goToPrevious("touch");
    } else {
      if (touchDelta.x > threshold) handleSave();
    }
    setTouchStart(null);
    setTouchDelta({ x: 0, y: 0 });
    setIsDragging(false);
  };

  // Wheel scroll
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      if (isScrolling.current) return;
      if (Math.abs(e.deltaY) < 30) return;
      if (e.deltaY > 0) goToNext("wheel");
      else goToPrevious("wheel");
    },
    [goToNext, goToPrevious],
  );

  // Keyboard
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      // Native activation keys belong to the focused control, including when
      // focus returns to the page after a control disappears or a popup closes.
      if (e.key === "Enter" || e.key === " ") return;
      if (e.target instanceof Element && e.target.closest('a, button, input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="button"], [role="switch"], [role="combobox"]')) return;
      switch (e.key) {
        case "ArrowUp":
        case "k":
          e.preventDefault();
          goToPrevious("keyboard");
          break;
        case "ArrowDown":
        case "j":
          e.preventDefault();
          goToNext("keyboard");
          break;
        case "ArrowRight":
        case "s":
          e.preventDefault();
          handleSave();
          break;
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goToNext, goToPrevious, handleSave]);

  if (isLoading) return <PageLoading />;

  if (!currentDeal) {
    return (
      <main className="page-shell" data-centered>
        <EmptyState
          as="h1"
          icon={Compass}
          accent="trending"
          title="No deals to explore"
          action={<Link to="/" className="deal-action">Go home</Link>}
        />
      </main>
    );
  }

  const isSaved = savedDeals.has(currentDeal.id);
  const isVoted = getDealVote(currentDeal) === 1;
  const voteCount = getDealVoteCount(currentDeal);

  // Compute live drag translate (only for y-axis vertical drag, like Instagram rubber banding)
  const dragY =
    isDragging && Math.abs(touchDelta.y) > Math.abs(touchDelta.x)
      ? touchDelta.y * 0.35
      : 0;
  const dragX =
    isDragging && Math.abs(touchDelta.x) > Math.abs(touchDelta.y)
      ? touchDelta.x * 0.35
      : 0;

  return (
    <div
      ref={containerRef}
      className="explore-view fixed top-0 left-0 w-full h-[100dvh] bg-black overflow-hidden select-none touch-none overscroll-none"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onWheel={handleWheel}
    >
      <button
        type="button"
        className="explore-button absolute left-4 top-3 z-50 h-11! w-11! md:left-auto md:right-5 md:top-5"
        onClick={() => navigate("/")}
        title="Close explore"
        aria-label="Close explore"
      >
        <X />
      </button>

      {/*
        Instagram Reels-style: two cards layered.
        Current card: exits UP when going next, exits DOWN when going prev.
        Next card: enters from BELOW (100% down) when going next.
        Prev card: enters from ABOVE when going prev.
        On drag: current card follows finger vertically (rubber band).
      */}

      {/* --- NEXT CARD (slides in from bottom during "next" animation) --- */}
      {nextDeal && animating === "next" && (
        <div
          className="absolute inset-0"
          style={{
            transform:
              animating === "next" ? "translateY(0)" : "translateY(100%)",
            transition: "transform 350ms cubic-bezier(0.32, 0.72, 0, 1)",
            animation:
              "slideInFromBottom 350ms cubic-bezier(0.32, 0.72, 0, 1) forwards",
          }}
        >
          <DealCard
            deal={nextDeal}
            isSaved={savedDeals.has(nextDeal.id)}
            isVoted={getDealVote(nextDeal) === 1}
            voteCount={getDealVoteCount(nextDeal)}
            onSave={() => {}}
            onVote={() => {}}
            onVisitStore={() => {
              captureEvent(
                "deal:merchant_click_intent",
                getDealEventProperties(nextDeal, "explore"),
              );
              trackClick.mutate(nextDeal.id);
              window.open(
                nextDeal.affiliateUrl ?? nextDeal.productUrl,
                "_blank",
              );
            }}
          />
        </div>
      )}

      {/* --- PREV CARD (slides in from top during "prev" animation) --- */}
      {prevDeal && animating === "prev" && (
        <div
          className="absolute inset-0"
          style={{
            animation:
              "slideInFromTop 350ms cubic-bezier(0.32, 0.72, 0, 1) forwards",
          }}
        >
          <DealCard
            deal={prevDeal}
            isSaved={savedDeals.has(prevDeal.id)}
            isVoted={getDealVote(prevDeal) === 1}
            voteCount={getDealVoteCount(prevDeal)}
            onSave={() => {}}
            onVote={() => {}}
            onVisitStore={() => {
              captureEvent(
                "deal:merchant_click_intent",
                getDealEventProperties(prevDeal, "explore"),
              );
              trackClick.mutate(prevDeal.id);
              window.open(
                prevDeal.affiliateUrl ?? prevDeal.productUrl,
                "_blank",
              );
            }}
          />
        </div>
      )}

      {/* --- CURRENT CARD (exits during animation) --- */}
      <div
        className="absolute inset-0"
        style={{
          transform:
            animating === "next"
              ? "translateY(-100%)"
              : animating === "prev"
                ? "translateY(100%)"
                : `translate(${dragX}px, ${dragY}px)`,
          transition: animating
            ? "transform 350ms cubic-bezier(0.32, 0.72, 0, 1)"
            : "none",
        }}
      >
        <DealCard
          deal={currentDeal}
          isSaved={isSaved}
          isVoted={isVoted}
          voteCount={voteCount}
          onSave={handleSave}
          onVote={handleVote}
          onVisitStore={handleVisitStore}
        />
      </div>

      {/* Keyframe injection */}
      <style>{`
        @keyframes slideInFromBottom {
          from { transform: translateY(100%); }
          to   { transform: translateY(0); }
        }
        @keyframes slideInFromTop {
          from { transform: translateY(-100%); }
          to   { transform: translateY(0); }
        }
      `}</style>

      <div className="absolute right-5 top-1/2 z-50 hidden -translate-y-1/2 flex-col gap-2 md:flex">
        <button
          type="button"
          className="explore-button"
          onClick={() => goToPrevious("button")}
          disabled={currentIndex === 0}
          title="Previous deal"
          aria-label="Previous deal"
        >
          <ChevronUp />
        </button>
        <button
          type="button"
          className="explore-button"
          onClick={() => goToNext("button")}
          disabled={currentIndex >= displayQueue.length - 1}
          title="Next deal"
          aria-label="Next deal"
        >
          <ChevronDown />
        </button>
      </div>
    </div>
  );
}

export default Explore;
