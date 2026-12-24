import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useAuthStore } from "@/store/authStore";
import api from "@/lib/api";
import { toast } from "sonner";
import { Bell, Link2, Loader2, Plus, Search, Trash2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, IconTile, PageHeader, Segmented } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { getRegionMeta, isDealRegion } from "@/lib/regions";
import { useCategories } from "@/hooks/useDeals";
import { cn } from "@/lib/utils";
import { formatTimeAgo } from "@/lib/time";

interface PriceAlert {
  id: string;
  mode: "KEYWORD" | "URL";
  keywords: string;
  watchUrl: string | null;
  maxPrice: number | null;
  categoryId: string | null;
  region: string | null;
  isActive: boolean;
  lastTriggeredAt: string | null;
  createdAt: string;
}

function formatAlertPrice(maxPrice: number, region: string | null): string {
  if (!region || !isDealRegion(region)) {
    return Number(maxPrice).toLocaleString("en-US");
  }

  const regionMeta = getRegionMeta(region);
  return `${regionMeta.currencySymbol}${Number(maxPrice).toLocaleString(regionMeta.locale)}`;
}

const MAX_ALERTS = 10;

export function PriceAlerts() {
  const { isAuthenticated, user } = useAuthStore();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const alertsQueryKey = ["alerts", user?.id ?? null] as const;
  const {
    data: alerts = [],
    isLoading,
    isError,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: alertsQueryKey,
    queryFn: async ({ signal }) => {
      const response = (await api.getAlerts(signal)) as {
        success: boolean;
        data: PriceAlert[];
      };
      return response.data;
    },
    enabled: isAuthenticated,
    staleTime: 1000 * 60,
  });
  const { data: categories = [] } = useCategories();
  const [isCreating, setIsCreating] = useState(false);
  const [showForm, setShowForm] = useState(false);

  // Form state
  const [mode, setMode] = useState<"KEYWORD" | "URL">("KEYWORD");
  const [keywords, setKeywords] = useState("");
  const [watchUrl, setWatchUrl] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [region, setRegion] = useState("");

  useEffect(() => {
    if (isError) {
      toast.error("We couldn't load your price alerts. Please try again.", {
        id: "price-alerts-load-error",
      });
    }
  }, [isError]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "KEYWORD" && !keywords.trim()) return;
    if (mode === "URL" && !watchUrl.trim()) return;
    setIsCreating(true);

    try {
      const data: Parameters<typeof api.createAlert>[0] = { mode };
      if (mode === "KEYWORD") {
        data.keywords = keywords.trim();
      } else {
        data.watchUrl = watchUrl.trim();
      }
      if (maxPrice) data.maxPrice = Number(maxPrice);
      if (mode === "KEYWORD" && categoryId) data.categoryId = categoryId;
      if (isDealRegion(region)) data.region = region;

      await api.createAlert(data);
      toast.success(
        mode === "URL"
          ? "Watchlist added. You'll be notified when that product link appears at your target price."
          : "Alert created! You'll be notified when matching deals appear.",
      );
      setMode("KEYWORD");
      setKeywords("");
      setWatchUrl("");
      setMaxPrice("");
      setCategoryId("");
      setRegion("");
      setShowForm(false);
      await queryClient.invalidateQueries({ queryKey: alertsQueryKey });
    } catch {
      toast.error("We couldn't create your alert. Please try again.");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Delete this price alert? You will stop receiving its notifications. This cannot be undone.")) return;
    try {
      await api.deleteAlert(id);
      queryClient.setQueryData<PriceAlert[]>(alertsQueryKey, (current = []) =>
        current.filter((alert) => alert.id !== id),
      );
      toast.success("Alert deleted");
    } catch {
      toast.error("Failed to delete alert");
    }
  };

  const handleToggle = async (id: string) => {
    try {
      const res = (await api.toggleAlert(id)) as { success: boolean; data: PriceAlert };
      if (res.success) {
        queryClient.setQueryData<PriceAlert[]>(alertsQueryKey, (current = []) =>
          current.map((alert) =>
            alert.id === id
              ? { ...alert, isActive: res.data.isActive }
              : alert,
          ),
        );
        toast.success(res.data.isActive ? "Alert activated" : "Alert paused");
      }
    } catch {
      toast.error("Failed to toggle alert");
    }
  };

  return (
    <PageShell onBack={() => navigate(-1)}>
      <PageHeader
        icon={Bell}
        accent="drops"
        title="Price Alerts"
        meta={isLoading ? "Loading…" : `${alerts.length} of ${MAX_ALERTS} used`}
        action={
          showForm ? null : (
            <button type="button" className="deal-action" onClick={() => setShowForm(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New alert
            </button>
          )
        }
      />

      {showForm ? (
        <form
          onSubmit={handleCreate}
          className="page-panel motion-menu-enter mb-5 space-y-5 p-5 md:p-6"
        >
          <Segmented
            label="Alert type"
            value={mode}
            options={[
              { value: "KEYWORD", label: "Keyword" },
              { value: "URL", label: "Product link" },
            ]}
            onChange={setMode}
          />

          {mode === "KEYWORD" ? (
            <div>
              <label htmlFor="alert-keywords" className="mb-1.5 block text-sm font-medium">
                Keywords
              </label>
              <input
                id="alert-keywords"
                type="text"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="iPhone 15 Pro"
                aria-describedby="alert-keywords-hint"
                className="page-field"
                required
                minLength={2}
                maxLength={200}
              />
              <p id="alert-keywords-hint" className="mt-1.5 text-xs text-muted-foreground">
                A deal must contain every word.
              </p>
            </div>
          ) : (
            <div>
              <label htmlFor="alert-url" className="mb-1.5 block text-sm font-medium">
                Product link
              </label>
              <input
                id="alert-url"
                type="url"
                value={watchUrl}
                onChange={(e) => setWatchUrl(e.target.value)}
                placeholder="https://www.amazon.in/dp/…"
                className="page-field"
                required
              />
            </div>
          )}

          <div className={cn("grid gap-4", mode === "KEYWORD" ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
            <div>
              <label htmlFor="alert-price" className="mb-1.5 block text-sm font-medium">
                Max price
              </label>
              <input
                id="alert-price"
                type="number"
                inputMode="numeric"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Any price"
                className="page-field tabular-nums"
                min={1}
              />
            </div>
            {mode === "KEYWORD" ? (
              <div>
                <label htmlFor="alert-category" className="mb-1.5 block text-sm font-medium">
                  Category
                </label>
                <select
                  id="alert-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="page-field"
                >
                  <option value="">Any category</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div>
              <label htmlFor="alert-region" className="mb-1.5 block text-sm font-medium">
                Region
              </label>
              <select
                id="alert-region"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="page-field"
              >
                <option value="">Any region</option>
                <option value="INDIA">🇮🇳 India</option>
                <option value="CANADA">🇨🇦 Canada</option>
                <option value="WORLD">🌍 World</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={
                isCreating ||
                (mode === "KEYWORD" ? !keywords.trim() : !watchUrl.trim())
              }
              className="deal-action"
            >
              {isCreating ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Create alert
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-11 rounded-xl px-4 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <div className="page-panel page-rows">
        {isLoading ? (
          Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="page-row">
              <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/3" />
                <Skeleton className="h-3 w-1/2" />
              </div>
            </div>
          ))
        ) : isError ? (
          <EmptyState
            role="alert"
            icon={Bell}
            title="We couldn't load your alerts"
            action={
              <button
                type="button"
                className="deal-action"
                disabled={isFetching}
                onClick={() => void refetch()}
              >
                {isFetching ? "Retrying…" : "Try again"}
              </button>
            }
          />
        ) : alerts.length === 0 ? (
          <EmptyState
            icon={Bell}
            accent="drops"
            title="No alerts yet"
            body="Name a product and a price. We'll tell you when it drops."
          />
        ) : (
          alerts.map((alert) => (
            <div key={alert.id} className="page-row">
              <span className={cn("transition-opacity", !alert.isActive && "opacity-45")}>
                <IconTile
                  icon={alert.mode === "URL" ? Link2 : Search}
                  accent={alert.isActive ? "drops" : "ink"}
                />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                  <h2
                    className={cn(
                      "min-w-0 truncate text-[15px] font-semibold tracking-[-0.01em]",
                      !alert.isActive && "text-muted-foreground",
                    )}
                  >
                    {alert.keywords}
                  </h2>
                  {alert.maxPrice ? (
                    <span className="page-chip" data-tint="green">
                      ≤ {formatAlertPrice(alert.maxPrice, alert.region)}
                    </span>
                  ) : null}
                  {alert.region && isDealRegion(alert.region) ? (
                    <span className="page-chip">
                      {getRegionMeta(alert.region).icon} {getRegionMeta(alert.region).label}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {!alert.isActive
                    ? "Paused"
                    : alert.lastTriggeredAt
                      ? `Last match ${formatTimeAgo(alert.lastTriggeredAt)}`
                      : "No matches yet"}
                  {alert.watchUrl ? ` · ${alert.watchUrl}` : null}
                </p>
              </div>
              <Switch
                checked={alert.isActive}
                onCheckedChange={() => handleToggle(alert.id)}
                aria-label={`${alert.isActive ? "Pause" : "Resume"} alert for ${alert.keywords}`}
              />
              <button
                type="button"
                className="page-icon-button"
                data-danger=""
                onClick={() => handleDelete(alert.id)}
                title="Delete alert"
                aria-label={`Delete alert for ${alert.keywords}`}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </div>
          ))
        )}
      </div>
    </PageShell>
  );
}

export default PriceAlerts;
