import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Bell, Check, Loader2, LogOut, Mail, Settings2, Shield } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { IconTile, PageHeader, Segmented } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { useAuthStore } from "@/store/authStore";
import { useCategories } from "@/hooks/useDeals";
import api from "@/lib/api";
import { getCategoryIcon } from "@/lib/categoryIcons";
import { getCategoryIconStyle, getCategoryPillStyle } from "@/lib/homeUtils";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Preferences {
  emailNotifications: boolean;
  pushNotifications: boolean;
  preferredCategories: string[];
  minDiscountPercent: number;
}

const DISCOUNT_OPTIONS = [10, 20, 30, 50, 70];

export function Settings() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const queryClient = useQueryClient();
  const { data: categories = [] } = useCategories();
  const preferencesQueryKey = ["preferences", user?.id ?? null] as const;
  const { data: savedPreferences, isLoading } = useQuery({
    queryKey: preferencesQueryKey,
    queryFn: async ({ signal }) => {
      const response = (await api.getPreferences(signal)) as {
        success: boolean;
        data: Preferences;
      };
      return response.data;
    },
    enabled: Boolean(user),
    initialData: user?.preferences,
    staleTime: 1000 * 60 * 5,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [preferences, setPreferences] = useState<Preferences>({
    emailNotifications: user?.preferences?.emailNotifications ?? true,
    pushNotifications: user?.preferences?.pushNotifications ?? false,
    preferredCategories: user?.preferences?.preferredCategories ?? [],
    minDiscountPercent: user?.preferences?.minDiscountPercent ?? 30,
  });
  const [hasChanges, setHasChanges] = useState(false);
  const [lastAppliedPreferences, setLastAppliedPreferences] =
    useState<Preferences | undefined>(user?.preferences);
  if (
    savedPreferences &&
    savedPreferences !== lastAppliedPreferences &&
    !hasChanges
  ) {
    setLastAppliedPreferences(savedPreferences);
    setPreferences({
      emailNotifications: savedPreferences.emailNotifications,
      pushNotifications: savedPreferences.pushNotifications,
      preferredCategories: savedPreferences.preferredCategories || [],
      minDiscountPercent: savedPreferences.minDiscountPercent,
    });
  }
  const updateField = <K extends keyof Preferences>(
    field: K,
    value: Preferences[K],
  ) => {
    setPreferences((prev) => ({ ...prev, [field]: value }));
    setHasChanges(true);
  };

  const toggleCategory = (categoryId: string) => {
    setPreferences((prev) => {
      const current = prev.preferredCategories;
      const updated = current.includes(categoryId)
        ? current.filter((id) => id !== categoryId)
        : [...current, categoryId];
      return { ...prev, preferredCategories: updated };
    });
    setHasChanges(true);
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await api.updatePreferences(preferences);
      queryClient.setQueryData(preferencesQueryKey, preferences);
      toast.success("Settings saved successfully!");
      setHasChanges(false);
    } catch {
      toast.error("We couldn't save your settings. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <PageShell onBack={() => navigate(-1)}>
      <PageHeader icon={Settings2} title="Settings" />

      {isLoading ? (
        <div className="space-y-4" role="status" aria-label="Loading settings">
          <Skeleton className="h-24 rounded-[20px]" />
          <Skeleton className="h-36 rounded-[20px]" />
          <Skeleton className="h-56 rounded-[20px]" />
        </div>
      ) : (
        <div className="space-y-8">
          <section className="page-panel flex items-center gap-4 p-5">
            <Avatar className="h-14 w-14 shrink-0">
              <AvatarImage src={user?.avatarUrl || undefined} alt="" />
              <AvatarFallback className="text-lg font-semibold">
                {(user?.name || user?.email || "?").charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[17px] font-semibold tracking-[-0.02em]">
                {user?.name || "Anonymous User"}
              </h2>
              <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
            </div>
            <span className="page-chip max-sm:hidden">
              <Shield aria-hidden="true" />
              Google account
            </span>
          </section>

          <section>
            <h2 className="page-panel-title">Notifications</h2>
            <div className="page-panel page-rows">
              <div className="page-row">
                <IconTile icon={Mail} accent="trending" />
                <Label htmlFor="email-notifications" className="flex-1 self-stretch text-[15px]">
                  Email
                </Label>
                <Switch
                  id="email-notifications"
                  checked={preferences.emailNotifications}
                  onCheckedChange={(checked: boolean) =>
                    updateField("emailNotifications", checked)
                  }
                />
              </div>
              <div className="page-row">
                <IconTile icon={Bell} accent="today" />
                <Label htmlFor="push-notifications" className="flex-1 self-stretch text-[15px]">
                  Browser
                </Label>
                <Switch
                  id="push-notifications"
                  checked={preferences.pushNotifications}
                  onCheckedChange={(checked: boolean) =>
                    updateField("pushNotifications", checked)
                  }
                />
              </div>
            </div>
          </section>

          <section>
            <h2 className="page-panel-title">Minimum discount</h2>
            <Segmented
              className="grid w-full max-sm:[&_button]:px-1"
              label="Minimum discount"
              value={preferences.minDiscountPercent}
              options={DISCOUNT_OPTIONS.map((value) => ({ value, label: `${value}%` }))}
              onChange={(value) => updateField("minDiscountPercent", value)}
            />
          </section>

          <section>
            <h2 className="page-panel-title">Favourite categories</h2>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const isSelected = preferences.preferredCategories.includes(cat.id);
                return (
                  <button
                    key={cat.id}
                    aria-pressed={isSelected}
                    type="button"
                    onClick={() => toggleCategory(cat.id)}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-2 rounded-full border py-1.5 pl-2 pr-4 text-sm font-medium transition-[transform,background-color,border-color,color] duration-150 ease-out active:scale-[0.97]",
                      isSelected
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    style={getCategoryPillStyle(cat.color, isSelected)}
                  >
                    <span
                      className="grid h-7 w-7 place-items-center rounded-full text-sm leading-none"
                      style={getCategoryIconStyle(cat.color, isSelected)}
                      aria-hidden="true"
                    >
                      {isSelected ? <Check className="h-3.5 w-3.5" /> : getCategoryIcon(cat)}
                    </span>
                    {cat.name}
                  </button>
                );
              })}
            </div>
          </section>

          <section>
            <h2 className="page-panel-title">Account</h2>
            <div className="page-panel page-rows">
              <Link to="/privacy-policy" className="page-row" data-interactive="">
                <IconTile icon={Shield} accent="drops" />
                <span className="text-[15px] font-medium">Data &amp; privacy</span>
              </Link>
              <button
                type="button"
                className="page-row w-full text-left"
                data-interactive=""
                onClick={() => void logout()}
              >
                <IconTile icon={LogOut} />
                <span className="text-[15px] font-medium">Sign out</span>
              </button>
            </div>
          </section>

          {hasChanges ? (
            <div className="motion-menu-enter page-panel sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 mx-auto flex w-full max-w-sm items-center justify-between gap-3 py-2 pl-5 pr-2 md:bottom-6">
              <span className="text-sm font-medium" role="status">Unsaved changes</span>
              <button
                type="button"
                className="deal-action"
                onClick={handleSave}
                disabled={isSaving}
              >
                {isSaving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : null}
                Save
              </button>
            </div>
          ) : null}
        </div>
      )}
    </PageShell>
  );
}

export default Settings;
