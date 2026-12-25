import { useState, type CSSProperties } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { Bell, Check, Loader2, LogOut, Mail, Settings2, Shield } from "lucide-react";
import { categoryArt, categoryStyle } from "@savekaro/content/categories";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { PageHeader } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";
import { useCategories } from "@/hooks/useDeals";
import api from "@/lib/api";
import { toast } from "sonner";
import "./settings.css";

interface Preferences {
  emailNotifications: boolean;
  pushNotifications: boolean;
  preferredCategories: string[];
  minDiscountPercent: number;
}

const DISCOUNT_OPTIONS = [10, 20, 30, 50, 70];
const SHELF_SIZE = 4;
const THEMES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

export function Settings() {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const isDarkMode = useUiStore((state) => state.isDarkMode);
  const toggleDarkMode = useUiStore((state) => state.toggleDarkMode);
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
      setLastAppliedPreferences(preferences);
      toast.success("Settings saved successfully!");
      setHasChanges(false);
    } catch {
      toast.error("We couldn't save your settings. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const discardChanges = () => {
    if (lastAppliedPreferences) {
      setPreferences({
        ...lastAppliedPreferences,
        preferredCategories: lastAppliedPreferences.preferredCategories || [],
      });
    }
    setHasChanges(false);
  };

  const discount = preferences.minDiscountPercent;
  const discountStop = DISCOUNT_OPTIONS.reduce(
    (best, option, index) =>
      Math.abs(option - discount) < Math.abs(DISCOUNT_OPTIONS[best] - discount) ? index : best,
    0,
  );
  const shelf = preferences.preferredCategories
    .map((id) => categories.find((category) => category.id === id))
    .filter((category) => category !== undefined)
    .slice(-SHELF_SIZE);

  return (
    <PageShell onBack={() => navigate(-1)}>
      <PageHeader icon={Settings2} title="Settings" />

      {isLoading ? (
        <div className="settings-layout" role="status" aria-label="Loading settings">
          <Skeleton className="h-64 rounded-[20px]" />
          <div className="settings-main">
            <Skeleton className="h-80 rounded-[20px]" />
            <Skeleton className="h-48 rounded-[20px]" />
          </div>
        </div>
      ) : (
        <>
          <div className="settings-layout">
            <section className="page-panel settings-profile">
              <div className="settings-shelf" aria-hidden="true">
                {shelf.map((category) => (
                  <img key={category.id} src={categoryArt(category.slug)} alt="" />
                ))}
              </div>
              <div className="settings-identity">
                <Avatar className="settings-avatar">
                  <AvatarImage src={user?.avatarUrl || undefined} alt="" />
                  <AvatarFallback className="text-2xl font-semibold">
                    {(user?.name || user?.email || "?").charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                <h2 className="truncate text-lg font-semibold tracking-[-0.02em]">
                  {user?.name || "Anonymous User"}
                </h2>
                <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
              </div>
            </section>

            <div className="settings-main">
              <section className="page-panel settings-section">
                <h2>Favourite categories</h2>
                <div className="settings-picks">
                  {categories.map((category) => (
                    <button
                      key={category.id}
                      type="button"
                      className="settings-pick"
                      aria-pressed={preferences.preferredCategories.includes(category.id)}
                      style={{ "--tint": categoryStyle(category.slug).tint } as CSSProperties}
                      onClick={() => toggleCategory(category.id)}
                    >
                      <img src={categoryArt(category.slug)} alt="" decoding="async" />
                      <span>{category.name}</span>
                      <span className="settings-check" aria-hidden="true">
                        <Check className="h-3 w-3" strokeWidth={3} />
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="page-panel settings-section">
                <h2 id="minimum-discount">Minimum discount</h2>
                <div className="settings-discount">
                  <output htmlFor="minimum-discount-range">{discount}%</output>
                  <p aria-hidden="true">
                    ₹{(10 * (100 - discount)).toLocaleString("en-IN")}
                    <s>₹1,000</s>
                  </p>
                </div>
                <input
                  id="minimum-discount-range"
                  type="range"
                  className="settings-range"
                  min={0}
                  max={DISCOUNT_OPTIONS.length - 1}
                  step={1}
                  value={discountStop}
                  aria-labelledby="minimum-discount"
                  aria-valuetext={`${discount}%`}
                  style={{ "--progress": discountStop / (DISCOUNT_OPTIONS.length - 1) } as CSSProperties}
                  onChange={(event) =>
                    updateField("minDiscountPercent", DISCOUNT_OPTIONS[Number(event.target.value)])
                  }
                />
                <div className="settings-stops" aria-hidden="true">
                  {DISCOUNT_OPTIONS.map((option) => <span key={option}>{option}</span>)}
                </div>
              </section>

              <div className="settings-pair">
                <section className="page-panel settings-section">
                  <h2>Notifications</h2>
                  <div className="settings-toggle">
                    <Mail aria-hidden="true" />
                    <Label htmlFor="email-notifications" className="flex-1 self-stretch text-[15px]">
                      Email
                    </Label>
                    <Switch
                      id="email-notifications"
                      className="settings-switch"
                      checked={preferences.emailNotifications}
                      onCheckedChange={(checked: boolean) => updateField("emailNotifications", checked)}
                    />
                  </div>
                  <div className="settings-toggle">
                    <Bell aria-hidden="true" />
                    <Label htmlFor="push-notifications" className="flex-1 self-stretch text-[15px]">
                      Browser
                    </Label>
                    <Switch
                      id="push-notifications"
                      className="settings-switch"
                      checked={preferences.pushNotifications}
                      onCheckedChange={(checked: boolean) => updateField("pushNotifications", checked)}
                    />
                  </div>
                </section>

                <section className="page-panel settings-section">
                  <h2>Appearance</h2>
                  <div className="settings-themes">
                    {THEMES.map((theme) => {
                      const isActive = isDarkMode === (theme.id === "dark");
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          className="settings-theme"
                          data-mock={theme.id}
                          aria-pressed={isActive}
                          onClick={() => {
                            if (!isActive) toggleDarkMode();
                          }}
                        >
                          <span className="settings-theme-art" aria-hidden="true">
                            <i /><i /><i /><i /><i /><i /><i /><i />
                          </span>
                          {theme.label}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>

            <section className="page-panel page-rows" aria-label="Account">
              <Link to="/privacy-policy" className="page-row" data-interactive="">
                <Shield className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                <span className="text-[15px] font-medium">Data &amp; privacy</span>
              </Link>
              <button
                type="button"
                className="page-row w-full text-left"
                data-interactive=""
                onClick={() => void logout()}
              >
                <LogOut className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                <span className="text-[15px] font-medium">Sign out</span>
              </button>
            </section>
          </div>

          {hasChanges ? (
            <div className="motion-menu-enter page-panel sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 mx-auto mt-6 flex w-full max-w-sm items-center gap-1 py-2 pl-5 pr-2 md:bottom-6">
              <span className="flex-1 text-sm font-medium" role="status">Unsaved changes</span>
              <button
                type="button"
                className="min-h-11 rounded-lg px-3 text-[13px] font-semibold text-muted-foreground hover:text-foreground"
                onClick={discardChanges}
                disabled={isSaving}
              >
                Discard
              </button>
              <button type="button" className="deal-action" onClick={handleSave} disabled={isSaving}>
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                Save
              </button>
            </div>
          ) : null}
        </>
      )}
    </PageShell>
  );
}

export default Settings;
