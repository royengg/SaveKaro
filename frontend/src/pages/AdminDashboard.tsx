import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { ExternalLink, Medal, Package, ShieldCheck, Target, Trash2, type LucideIcon } from "lucide-react";
import { PageShell } from "@/components/layout/PageShell";
import { EmptyState, Field, PageHeader, Segmented, type Accent } from "@/components/layout/page-kit";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import api from "@/lib/api";
import { useAuthStore } from "@/store/authStore";

interface AdminChallenge {
  id: string;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

interface AdminBadge {
  id: string;
  name: string;
  slug: string;
  icon: string;
  description: string;
  tier: string;
}

interface AdminApiResponse<T> {
  success: boolean;
  data: T;
}

interface AdminUserDeal {
  id: string;
  title: string;
  status: string;
  submittedBy?: { name: string | null };
  productUrl?: string;
  dealPrice?: number | null;
  createdAt?: string;
}

type AdminTab = "challenges" | "badges" | "deals";

const TABS: ReadonlyArray<{ value: AdminTab; label: string }> = [
  { value: "challenges", label: "Challenges" },
  { value: "badges", label: "Badges" },
  { value: "deals", label: "User deals" },
];

const formatDay = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** One panel of rows with matching loading, error and empty states. */
function AdminList({
  icon,
  accent,
  noun,
  isLoading,
  isError,
  isEmpty,
  children,
}: {
  icon: LucideIcon;
  accent: Accent;
  noun: string;
  isLoading: boolean;
  isError: boolean;
  isEmpty: boolean;
  children: ReactNode;
}) {
  if (isLoading) {
    return (
      <div className="page-panel page-rows" aria-busy="true" aria-label={`Loading ${noun}`}>
        {[0, 1, 2].map((row) => (
          <div key={row} className="page-row">
            <Skeleton className="h-10 w-10 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/5" />
              <Skeleton className="h-3 w-3/5" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (isError) {
    return (
      <div className="page-panel">
        <EmptyState icon={icon} accent={accent} title={`Couldn't load ${noun}`} role="alert" />
      </div>
    );
  }
  if (isEmpty) {
    return (
      <div className="page-panel">
        <EmptyState icon={icon} accent={accent} title={`No ${noun} yet`} />
      </div>
    );
  }
  return <ul className="page-panel page-rows">{children}</ul>;
}

export function AdminDashboard() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const queryClient = useQueryClient();
  const isAdmin = Boolean(user?.isAdmin);
  const [activeTab, setActiveTab] = useState<AdminTab>("challenges");

  // Challenge Form State
  const [challengeTitle, setChallengeTitle] = useState("");
  const [challengeDesc, setChallengeDesc] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [criteria, setCriteria] = useState("{}");

  // Badge Form State
  const [badgeName, setBadgeName] = useState("");
  const [badgeSlug, setBadgeSlug] = useState("");
  const [badgeIcon, setBadgeIcon] = useState("🏆");
  const [badgeDesc, setBadgeDesc] = useState("");
  const [badgeTier, setBadgeTier] = useState("BRONZE");
  const [badgeCriteria, setBadgeCriteria] = useState(
    '{"type": "reputation", "threshold": 100}',
  );

  const { data: challenges = [], isError: isChallengesError, isLoading: isChallengesLoading } = useQuery({
    queryKey: ["admin", "challenges"],
    queryFn: async ({ signal }) => {
      const response = (await api.getChallenges(signal)) as AdminApiResponse<AdminChallenge[]>;
      return response.data;
    },
    enabled: isAdmin,
    staleTime: 1000 * 60,
  });
  const { data: badges = [], isError: isBadgesError, isLoading: isBadgesLoading } = useQuery({
    queryKey: ["admin", "badges"],
    queryFn: async ({ signal }) => {
      const response = (await api.getBadges(signal)) as AdminApiResponse<AdminBadge[]>;
      return response.data;
    },
    enabled: isAdmin,
    staleTime: 1000 * 60,
  });
  const { data: userDeals = [], isError: isUserDealsError, isLoading: isUserDealsLoading } = useQuery({
    queryKey: ["admin", "user-deals"],
    queryFn: async ({ signal }) => {
      const response = (await api.getDeals({
        source: "USER_SUBMITTED",
        showInactive: true,
        limit: 50,
      }, signal)) as AdminApiResponse<AdminUserDeal[]>;
      return response.data;
    },
    enabled: isAdmin,
    staleTime: 1000 * 30,
  });

  useEffect(() => {
    if (!user?.isAdmin) {
      toast.error("Unauthorized access");
      navigate("/");
      return;
    }

  }, [navigate, user]);

  useEffect(() => {
    if (isChallengesError) {
      toast.error("Failed to load challenges", {
        id: "admin-challenges-load-error",
      });
    }
    if (isBadgesError) {
      toast.error("Failed to load badges", { id: "admin-badges-load-error" });
    }
    if (isUserDealsError) {
      toast.error("Failed to load user deals", {
        id: "admin-user-deals-load-error",
      });
    }
  }, [isBadgesError, isChallengesError, isUserDealsError]);

  const onCreateChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsedCriteria;
    try {
      parsedCriteria = JSON.parse(criteria);
    } catch {
      toast.error("Invalid JSON in criteria field");
      return;
    }
    try {
      await api.createChallenge({
        title: challengeTitle,
        description: challengeDesc,
        criteria: parsedCriteria,
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
      });
      toast.success("Challenge created!");
      void queryClient.invalidateQueries({ queryKey: ["admin", "challenges"] });
    } catch {
      toast.error("Failed to create challenge");
    }
  };

  const handleCreateBadge = async (e: React.FormEvent) => {
    e.preventDefault();
    let parsedCriteria;
    try {
      parsedCriteria = JSON.parse(badgeCriteria);
    } catch {
      toast.error("Invalid JSON in criteria field");
      return;
    }
    try {
      await api.request("/api/gamification/badges", {
        method: "POST",
        body: {
          name: badgeName,
          slug: badgeSlug,
          icon: badgeIcon,
          description: badgeDesc,
          tier: badgeTier,
          criteria: parsedCriteria,
        },
      });
      toast.success("Badge created!");
      void queryClient.invalidateQueries({ queryKey: ["admin", "badges"] });
    } catch {
      toast.error("Failed to create badge");
    }
  };

  const deleteDeal = async (id: string) => {
    if (!confirm("Are you sure you want to delete this deal?")) return;
    try {
      await api.deleteDeal(id);
      toast.success("Deal deleted");
      void queryClient.invalidateQueries({ queryKey: ["admin", "user-deals"] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to delete deal");
    }
  };

  return (
    <PageShell width="wide">
      <PageHeader icon={ShieldCheck} title="Admin" />
      <Segmented label="Admin section" value={activeTab} options={TABS} onChange={setActiveTab} className="mb-6 max-sm:grid" />

      {activeTab === "challenges" ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <form onSubmit={onCreateChallenge} className="page-panel grid gap-4 p-5 sm:grid-cols-2 md:p-6">
            <h2 className="text-base font-semibold tracking-[-0.015em] sm:col-span-2">New challenge</h2>
            <Field id="challenge-title" label="Title" className="sm:col-span-2">
              <input id="challenge-title" className="page-field" value={challengeTitle} onChange={(e) => setChallengeTitle(e.target.value)} placeholder="e.g. Best Tech Deal Under ₹1000" />
            </Field>
            <Field id="challenge-description" label="Description" className="sm:col-span-2">
              <input id="challenge-description" className="page-field" value={challengeDesc} onChange={(e) => setChallengeDesc(e.target.value)} />
            </Field>
            <Field id="challenge-start" label="Starts">
              <input id="challenge-start" className="page-field" type="datetime-local" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <Field id="challenge-end" label="Ends">
              <input id="challenge-end" className="page-field" type="datetime-local" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </Field>
            <Field id="challenge-criteria" label="Criteria (JSON)" className="sm:col-span-2">
              <input id="challenge-criteria" className="page-field font-mono" value={criteria} onChange={(e) => setCriteria(e.target.value)} />
            </Field>
            <button type="submit" className="deal-action sm:col-span-2">Create challenge</button>
          </form>

          <AdminList icon={Target} accent="trending" noun="challenges" isLoading={isChallengesLoading} isError={isChallengesError} isEmpty={challenges.length === 0}>
            {challenges.map((challenge) => (
              <li key={challenge.id} className="page-row items-start">
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium leading-snug">{challenge.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{challenge.description}</p>
                  <p className="mt-1.5 text-xs tabular-nums text-muted-foreground">Ends {formatDay(challenge.endDate)}</p>
                </div>
                <span className="page-chip" data-tint={challenge.isActive ? "green" : undefined}>
                  {challenge.isActive ? "Active" : "Inactive"}
                </span>
              </li>
            ))}
          </AdminList>
        </div>
      ) : null}

      {activeTab === "badges" ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
          <form onSubmit={handleCreateBadge} className="page-panel grid grid-cols-2 gap-4 p-5 md:p-6">
            <h2 className="col-span-2 text-base font-semibold tracking-[-0.015em]">New badge</h2>
            <Field id="badge-name" label="Name">
              <input id="badge-name" className="page-field" value={badgeName} onChange={(e) => setBadgeName(e.target.value)} placeholder="Hot Finder" />
            </Field>
            <Field id="badge-slug" label="Slug">
              <input id="badge-slug" className="page-field" value={badgeSlug} onChange={(e) => setBadgeSlug(e.target.value)} placeholder="hot-finder" />
            </Field>
            <Field id="badge-icon" label="Emoji">
              <input id="badge-icon" className="page-field" value={badgeIcon} onChange={(e) => setBadgeIcon(e.target.value)} placeholder="🔥" />
            </Field>
            <Field id="badge-tier" label="Tier">
              <input id="badge-tier" className="page-field" value={badgeTier} onChange={(e) => setBadgeTier(e.target.value)} placeholder="BRONZE" />
            </Field>
            <Field id="badge-description" label="Description" className="col-span-2">
              <input id="badge-description" className="page-field" value={badgeDesc} onChange={(e) => setBadgeDesc(e.target.value)} />
            </Field>
            <Field id="badge-criteria" label="Criteria (JSON)" className="col-span-2">
              <input id="badge-criteria" className="page-field font-mono" value={badgeCriteria} onChange={(e) => setBadgeCriteria(e.target.value)} />
            </Field>
            <button type="submit" className="deal-action col-span-2">Create badge</button>
          </form>

          <AdminList icon={Medal} accent="today" noun="badges" isLoading={isBadgesLoading} isError={isBadgesError} isEmpty={badges.length === 0}>
            {badges.map((badge) => (
              <li key={badge.id} className="page-row">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-secondary text-2xl leading-none" aria-hidden="true">{badge.icon}</span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium leading-snug">{badge.name}</h3>
                  <p className="mt-0.5 text-sm text-muted-foreground">{badge.description}</p>
                </div>
                <span className="page-chip capitalize">{badge.tier.toLowerCase()}</span>
              </li>
            ))}
          </AdminList>
        </div>
      ) : null}

      {activeTab === "deals" ? (
        <AdminList icon={Package} accent="liked" noun="user deals" isLoading={isUserDealsLoading} isError={isUserDealsError} isEmpty={userDeals.length === 0}>
          {userDeals.map((deal) => (
            <li key={deal.id} className="page-row">
              <div className="min-w-0 flex-1">
                <h3 className="font-medium leading-snug">
                  {deal.productUrl ? (
                    <a href={deal.productUrl} target="_blank" rel="noreferrer" className="group inline-flex max-w-full items-center gap-1.5 rounded underline-offset-4 hover:underline">
                      <span className="line-clamp-2">{deal.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </a>
                  ) : (
                    deal.title
                  )}
                </h3>
                <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                  {[
                    deal.submittedBy?.name || "Unknown",
                    deal.dealPrice ? `₹${Number(deal.dealPrice).toLocaleString("en-IN")}` : null,
                    deal.createdAt ? formatDay(deal.createdAt) : null,
                  ].filter(Boolean).join(" · ")}
                </p>
              </div>
              <button type="button" className="page-icon-button" data-danger aria-label={`Delete ${deal.title}`} title="Delete deal" onClick={() => void deleteDeal(deal.id)}>
                <Trash2 />
              </button>
            </li>
          ))}
        </AdminList>
      ) : null}
    </PageShell>
  );
}

export default AdminDashboard;
