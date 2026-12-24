import { useDealImage } from "@/hooks/useDealImage";
import { Link } from "react-router-dom";
import { ExternalLink, ShoppingCart, Trash2 } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { getCategoryIcon } from "@/lib/categoryIcons";
import { useDealCartStore } from "@/store/dealCartStore";
import { useFilterStore } from "@/store/filterStore";
import { useTrackClick } from "@/hooks/useDeals";
import { getCurrencySymbol } from "@/lib/currency";
import { captureEvent, getDealEventProperties } from "@/lib/analytics/events";

type CartItem = ReturnType<typeof useDealCartStore.getState>["items"][number];

function formatPrice(item: CartItem, value: number) {
  return `${getCurrencySymbol(item.currency)}${value.toLocaleString(
    item.currency === "INR" ? "en-IN" : "en-US",
  )}`;
}

function CartThumb({ item }: { item: CartItem }) {
  const { imageUrl, onImageError } = useDealImage(item);
  return (
    <Link
      to={`/deal/${item.id}`}
      tabIndex={-1}
      aria-hidden="true"
      className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-[14px] bg-secondary sm:h-28 sm:w-28"
    >
      {imageUrl ? (
        <img
          src={imageUrl}
          onError={onImageError}
          alt=""
          className="h-full w-full object-contain p-2"
          loading="lazy"
        />
      ) : (
        <span className="text-4xl">{getCategoryIcon(item.category)}</span>
      )}
    </Link>
  );
}

export default function Cart() {
  const items = useDealCartStore((state) => state.items);
  const removeDeal = useDealCartStore((state) => state.removeDeal);
  const clearCart = useDealCartStore((state) => state.clearCart);
  const { resetFilters } = useFilterStore();
  const trackClick = useTrackClick();

  const handleClearCart = () => {
    if (!window.confirm(`Remove all ${items.length} deals from your cart? This cannot be undone.`)) return;
    const previousItemCount = items.length;
    clearCart();
    captureEvent("cart:clear", { previous_item_count: previousItemCount });
  };

  const handleRemoveDeal = (item: (typeof items)[number]) => {
    removeDeal(item.id);
    captureEvent("cart:item_change", {
      ...getDealEventProperties(
        { ...item, source: item.source ?? "unknown" },
        "cart",
      ),
      action: "remove",
      cart_item_count: useDealCartStore.getState().items.length,
    });
  };

  return (
    <PageShell>
      <PageHeader
        icon={ShoppingCart}
        accent="liked"
        title="Your Cart"
        meta={items.length > 0 ? `${items.length} ${items.length === 1 ? "deal" : "deals"}` : null}
        action={
          items.length > 0 ? (
            <button
              type="button"
              onClick={handleClearCart}
              className="min-h-11 rounded-xl px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              Clear all
            </button>
          ) : null
        }
      />

      <div className="page-panel page-rows">
        {items.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            accent="liked"
            title="Your cart is empty"
            action={
              <Link to="/" onClick={resetFilters} className="deal-action">
                Browse deals
              </Link>
            }
          />
        ) : (
          items.map((item) => {
            const title = item.cleanTitle || item.title;
            const dealPrice = item.dealPrice ? Number.parseFloat(item.dealPrice) : null;
            const originalPrice = item.originalPrice
              ? Number.parseFloat(item.originalPrice)
              : null;

            return (
              <article key={item.id} className="flex gap-4 p-4 sm:gap-5 sm:p-5">
                <CartThumb item={item} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-muted-foreground">
                        {item.store || item.category.name}
                        {item.discountPercent ? (
                          <span className="page-chip" data-tint="rose">
                            {item.discountPercent}% off
                          </span>
                        ) : null}
                      </p>
                      <h2 className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug tracking-[-0.015em] sm:text-[17px]">
                        <Link
                          to={`/deal/${item.id}`}
                          className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
                        >
                          {title}
                        </Link>
                      </h2>
                    </div>
                    <button
                      type="button"
                      className="page-icon-button -mr-2 -mt-1"
                      data-danger=""
                      onClick={() => handleRemoveDeal(item)}
                      title="Remove from cart"
                      aria-label={`Remove ${title} from cart`}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-3">
                    <p className="flex items-baseline gap-2 tabular-nums">
                      {dealPrice !== null ? (
                        <strong className="text-xl font-[650] tracking-[-0.035em]">
                          {formatPrice(item, dealPrice)}
                        </strong>
                      ) : (
                        <span className="text-sm text-muted-foreground">Check latest price</span>
                      )}
                      {originalPrice !== null && originalPrice > (dealPrice ?? 0) ? (
                        <del className="text-[13px] text-muted-foreground">
                          {formatPrice(item, originalPrice)}
                        </del>
                      ) : null}
                    </p>
                    <a
                      href={item.affiliateUrl ?? item.productUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="deal-action"
                      onClick={() => {
                        captureEvent("deal:merchant_click_intent", {
                          ...getDealEventProperties(
                            { ...item, source: item.source ?? "unknown" },
                            "cart",
                          ),
                        });
                        trackClick.mutate(item.id);
                      }}
                    >
                      Visit store
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>
    </PageShell>
  );
}
