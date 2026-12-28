import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Crown, Gem, Trophy, User } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, PageHeader, Segmented } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";
import { usePageMeta } from "@/hooks/usePageMeta";
import "./leaderboard.css";

interface LeaderboardEntry {
  id: string;
  reputationScore: number;
  weeklyUpvotes: number;
  weeklyDeals: number;
  userId: string;
  user: {
    id: string;
    name: string | null;
    avatarUrl: string | null;
  };
}

interface LeaderboardApiResponse {
  success: boolean;
  data: LeaderboardEntry[];
}

function HunterAvatar({ entry, className }: { entry: LeaderboardEntry; className?: string }) {
  return (
    <Avatar className={cn("shrink-0", className)}>
      <AvatarImage src={entry.user.avatarUrl || ""} alt="" />
      <AvatarFallback>
        <User className="h-4 w-4" aria-hidden="true" />
      </AvatarFallback>
    </Avatar>
  );
}

const hunterName = (entry: LeaderboardEntry) => entry.user.name || "Anonymous User";

export function Leaderboard() {
  usePageMeta({
    title: "Leaderboard",
    description:
      "See the top deal hunters on SaveKaro, weekly momentum, and the community members surfacing the sharpest deals.",
  });

  const { user } = useAuthStore();
  const [view, setView] = useState<"hunters" | "value">("hunters");
  const { data: topHunters = [], isError, isLoading, error } = useQuery({
    queryKey: ["leaderboard", 100],
    queryFn: async ({ signal }) => {
      const response = (await api.getLeaderboard(100, signal)) as LeaderboardApiResponse;
      return response.data;
    },
    staleTime: 1000 * 60 * 2,
  });
  useEffect(() => {
    if (isError) console.error("Failed to load leaderboard", error);
  }, [error, isError]);
  const userRank = user
    ? (() => {
        const index = topHunters.findIndex((entry) => entry.userId === user.id);
        return index >= 0 ? index + 1 : null;
      })()
    : null;
  const podium = topHunters.length >= 3 ? topHunters.slice(0, 3) : [];
  const ranked = topHunters.slice(podium.length);

  return (
    <PageShell width="narrow">
      <PageHeader
        icon={Trophy}
        accent="today"
        title="Leaderboard"
        meta={userRank ? `You're #${userRank} this week` : "This week"}
      />

      <Segmented
        className="w-full"
        label="Leaderboard"
        value={view}
        options={[
          { value: "hunters", label: "Top Hunters" },
          { value: "value", label: "Best Value Finds" },
        ]}
        onChange={setView}
      />

      {view === "value" ? (
        <EmptyState className="page-panel mt-5" icon={Gem} accent="trending" title="Coming soon" />
      ) : isLoading ? (
        <div className="mt-5 space-y-4" role="status" aria-label="Loading leaderboard">
          <Skeleton className="h-72 rounded-[20px]" />
          <Skeleton className="h-64 rounded-[20px]" />
        </div>
      ) : topHunters.length === 0 ? (
        <EmptyState
          className="page-panel mt-5"
          role={isError ? "alert" : undefined}
          icon={Trophy}
          accent="today"
          title={isError ? "We couldn't load the leaderboard" : "No rankings yet this week"}
          body={isError ? "Please try again later." : undefined}
        />
      ) : (
        <>
          {podium.length > 0 ? (
            <ol className="podium" aria-label="Top three hunters">
              {podium.map((entry, index) => (
                <li key={entry.id} className="podium-place" data-place={index + 1}>
                  <div className="podium-hunter">
                    {index === 0 ? <Crown className="podium-crown" aria-hidden="true" /> : null}
                    <HunterAvatar entry={entry} className="podium-avatar" />
                    <h2 className="podium-name">{hunterName(entry)}</h2>
                    <p className="podium-deals">{entry.weeklyDeals} deals</p>
                  </div>
                  <div className="podium-step">
                    <span className="podium-rank">{index + 1}</span>
                    <span className="podium-score">
                      {entry.reputationScore.toLocaleString("en-IN")}
                    </span>
                    <span className="podium-unit">points</span>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}

          {ranked.length > 0 ? (
            <ol className="page-panel page-rows mt-5" start={podium.length + 1}>
              {ranked.map((entry, index) => (
                <li
                  key={entry.id}
                  className={cn("page-row", entry.userId === user?.id && "bg-secondary")}
                >
                  <span className="w-6 shrink-0 text-center text-sm font-semibold tabular-nums text-muted-foreground">
                    {podium.length + index + 1}
                  </span>
                  <HunterAvatar entry={entry} className="h-10 w-10" />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[15px] font-semibold tracking-[-0.01em]">
                      {hunterName(entry)}
                    </h2>
                    <p className="truncate text-xs tabular-nums text-muted-foreground">
                      {entry.weeklyDeals} deals · {entry.weeklyUpvotes.toLocaleString("en-IN")} upvotes
                    </p>
                  </div>
                  <span className="text-lg font-[650] tabular-nums tracking-[-0.03em]">
                    {entry.reputationScore.toLocaleString("en-IN")}
                    <span className="sr-only"> points</span>
                  </span>
                </li>
              ))}
            </ol>
          ) : null}
        </>
      )}
    </PageShell>
  );
}

export default Leaderboard;
