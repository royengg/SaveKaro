import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUp,
  Bell,
  Check,
  CheckCheck,
  Info,
  MessageCircle,
  Tag,
  TrendingDown,
  type LucideIcon,
} from "lucide-react";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { toast } from "sonner";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useNotifications,
  type HomeUserSummary,
  type NotificationItem,
  type NotificationsResponse,
} from "@/hooks/useDeals";
import { useAuthStore } from "@/store/authStore";
import api from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatTimeAgo } from "@/lib/time";
import { EmptyState, IconTile, PageHeader, Segmented, type Accent } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { InfiniteScrollSentinel } from "@/components/data/InfiniteScrollSentinel";

const NOTIFICATION_LOOK: Partial<Record<NotificationItem["type"], [LucideIcon, Accent]>> = {
  NEW_DEAL: [Tag, "drops"],
  PRICE_DROP: [TrendingDown, "liked"],
  COMMENT_REPLY: [MessageCircle, "trending"],
  DEAL_UPVOTED: [ArrowUp, "today"],
  SYSTEM: [Info, "ink"],
};
const FALLBACK_LOOK: [LucideIcon, Accent] = [Bell, "today"];

export default function Notifications() {
  const { isAuthenticated, user } = useAuthStore();
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const {
    data: notificationsData,
    total,
    isLoading,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useNotifications({
    enabled: isAuthenticated,
    userId: user?.id ?? null,
    unreadOnly: showUnreadOnly,
  });
  const queryClient = useQueryClient();

  const notifications = notificationsData?.data || [];
  const unreadCount = notificationsData?.unreadCount || 0;

  const setNotificationsQueryData = (
    updater: (current: NotificationsResponse) => NotificationsResponse,
  ) => {
    queryClient.setQueriesData<InfiniteData<NotificationsResponse> | undefined>(
      { queryKey: ["notifications"] },
      (current) => current
        ? {
            ...current,
            pages: current.pages.map(updater),
          }
        : current,
    );
  };

  const setHomeUserSummaryQueryData = (
    updater: (current: HomeUserSummary) => HomeUserSummary,
  ) => {
    queryClient.setQueriesData<HomeUserSummary | undefined>(
      { queryKey: ["homeUserSummary"] },
      (current) => (current ? updater(current) : current),
    );
  };

  const handleMarkAsRead = async (id: string) => {
    const previousNotificationQueries =
      queryClient.getQueriesData<InfiniteData<NotificationsResponse>>({
        queryKey: ["notifications"],
      });
    const previousHomeUserSummaryQueries =
      queryClient.getQueriesData<HomeUserSummary>({
        queryKey: ["homeUserSummary"],
      });
    const previousUnreadCountQueries = queryClient.getQueriesData<number>({
      queryKey: ["unreadNotificationCount"],
    });
    const targetNotification = notificationsData?.data.find(
      (notification) => notification.id === id,
    );

    if (!targetNotification || targetNotification.isRead) {
      return;
    }

    setNotificationsQueryData((current) => ({
      ...current,
      unreadCount: Math.max(0, current.unreadCount - 1),
      data: current.data.map((notification) =>
        notification.id === id
          ? { ...notification, isRead: true }
          : notification,
      ),
    }));
    setHomeUserSummaryQueryData((current) => ({
      ...current,
      unreadNotificationCount: Math.max(0, current.unreadNotificationCount - 1),
    }));
    queryClient.setQueriesData<number | undefined>(
      { queryKey: ["unreadNotificationCount"] },
      (current) => typeof current === "number" ? Math.max(0, current - 1) : current,
    );

    try {
      await api.markNotificationRead(id);
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["homeUserSummary"] });
      queryClient.invalidateQueries({ queryKey: ["unreadNotificationCount"] });
    } catch {
      previousNotificationQueries.forEach(([queryKey, previousData]) => {
        queryClient.setQueryData(queryKey, previousData);
      });
      previousHomeUserSummaryQueries.forEach(([queryKey, previousData]) => {
        queryClient.setQueryData(queryKey, previousData);
      });
      previousUnreadCountQueries.forEach(([queryKey, previousData]) => {
        queryClient.setQueryData(queryKey, previousData);
      });
      toast.error("Failed to mark as read");
    }
  };

  const handleMarkAllAsRead = async () => {
    const previousNotificationQueries =
      queryClient.getQueriesData<InfiniteData<NotificationsResponse>>({
        queryKey: ["notifications"],
      });
    const previousHomeUserSummaryQueries =
      queryClient.getQueriesData<HomeUserSummary>({
        queryKey: ["homeUserSummary"],
      });
    const previousUnreadCountQueries = queryClient.getQueriesData<number>({
      queryKey: ["unreadNotificationCount"],
    });

    if (!notificationsData || notificationsData.unreadCount === 0) {
      return;
    }

    setNotificationsQueryData((current) => ({
      ...current,
      unreadCount: 0,
      data: current.data.map((notification) => ({
        ...notification,
        isRead: true,
      })),
    }));
    setHomeUserSummaryQueryData((current) => ({
      ...current,
      unreadNotificationCount: 0,
    }));
    queryClient.setQueriesData<number | undefined>(
      { queryKey: ["unreadNotificationCount"] },
      (current) => typeof current === "number" ? 0 : current,
    );

    try {
      await api.markAllNotificationsRead();
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["homeUserSummary"] });
      queryClient.invalidateQueries({ queryKey: ["unreadNotificationCount"] });
      toast.success("All notifications marked as read");
    } catch {
      previousNotificationQueries.forEach(([queryKey, previousData]) => {
        queryClient.setQueryData(queryKey, previousData);
      });
      previousHomeUserSummaryQueries.forEach(([queryKey, previousData]) => {
        queryClient.setQueryData(queryKey, previousData);
      });
      previousUnreadCountQueries.forEach(([queryKey, previousData]) => {
        queryClient.setQueryData(queryKey, previousData);
      });
      toast.error("Failed to mark all as read");
    }
  };

  return (
    <PageShell width="narrow">
      <PageHeader
        icon={Bell}
        accent="today"
        title="Notifications"
        meta={`${total} total`}
        action={
          unreadCount > 0 ? (
            <button type="button" className="deal-action" onClick={handleMarkAllAsRead}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              Mark all read
            </button>
          ) : null
        }
      />

      <Segmented
        label="Show notifications"
        value={showUnreadOnly ? "unread" : "all"}
        options={[
          { value: "all", label: "All" },
          { value: "unread", label: unreadCount > 0 ? `Unread · ${unreadCount}` : "Unread" },
        ]}
        onChange={(value) => setShowUnreadOnly(value === "unread")}
      />

      <div className="page-panel page-rows mt-4">
        {isLoading ? (
          Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="page-row">
              <Skeleton className="h-10 w-10 shrink-0 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/5" />
                <Skeleton className="h-3 w-3/4" />
              </div>
            </div>
          ))
        ) : notifications.length === 0 ? (
          <EmptyState
            icon={showUnreadOnly ? CheckCheck : Bell}
            accent={showUnreadOnly ? "drops" : "today"}
            title={showUnreadOnly ? "All caught up" : "No notifications yet"}
          />
        ) : (
          notifications.map((notification) => {
            const [icon, accent] = NOTIFICATION_LOOK[notification.type] ?? FALLBACK_LOOK;
            const dealId = notification.data?.dealId;
            return (
              <div
                key={notification.id}
                className="page-row"
                data-interactive={dealId ? "" : undefined}
              >
                <IconTile icon={icon} accent={accent} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <h2
                      className={cn(
                        "min-w-0 text-pretty text-[15px] tracking-[-0.01em]",
                        notification.isRead ? "font-medium" : "font-semibold",
                      )}
                    >
                      {dealId ? (
                        <Link
                          to={`/deal/${dealId}`}
                          className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-[19px] focus-visible:after:outline-2 focus-visible:after:-outline-offset-3 focus-visible:after:outline-foreground"
                          onClick={() => {
                            if (!notification.isRead) void handleMarkAsRead(notification.id);
                          }}
                        >
                          {notification.title}
                        </Link>
                      ) : (
                        notification.title
                      )}
                    </h2>
                    <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">
                      {formatTimeAgo(notification.createdAt)}
                    </span>
                    {!notification.isRead ? (
                      <span className="h-2 w-2 shrink-0 self-center rounded-full bg-[#e60023]">
                        <span className="sr-only">Unread</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[13px] leading-5 text-muted-foreground">
                    {notification.message}
                  </p>
                </div>
                {!notification.isRead ? (
                  <button
                    type="button"
                    className="page-icon-button"
                    onClick={() => handleMarkAsRead(notification.id)}
                    title="Mark as read"
                    aria-label={`Mark “${notification.title}” as read`}
                  >
                    <Check aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            );
          })
        )}
      </div>
      <InfiniteScrollSentinel
        hasNextPage={Boolean(hasNextPage)}
        isFetching={isFetchingNextPage}
        onLoadMore={() => void fetchNextPage()}
      />
    </PageShell>
  );
}
