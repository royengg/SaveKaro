import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getNextRegion, type DealRegion } from "@/lib/regions";

export type { DealRegion } from "@/lib/regions";

export interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  color: string | null;
  dealCount: number;
}

export interface Deal {
  id: string;
  title: string;
  cleanTitle?: string | null;
  brand?: string | null;
  description: string | null;
  originalPrice: string | null;
  dealPrice: string | null;
  discountPercent: number | null;
  currency: string;
  region: DealRegion;
  productUrl: string;
  affiliateUrl?: string | null;
  imageUrl: string | null;
  originalImageUrl?: string | null;
  store: string | null;
  source: "REDDIT" | "USER_SUBMITTED";
  redditScore: number;
  clickCount: number;
  upvoteCount: number;
  createdAt: string;
  status?: string;
  isActive?: boolean;
  expiresAt?: string | null;
  category: Category;
  submittedBy?: {
    id: string;
    name: string | null;
    avatarUrl: string | null;
  };
  _count?: {
    comments: number;
  };
  userUpvote?: number | null;
  userSaved?: boolean;
  priceHistory?: Array<{
    id: string;
    price: string;
    createdAt: string;
    source?: string;
  }>;
  /** Whether search engines may index this deal's page, as its server document says. */
  searchIndexable?: boolean;
  /** The pages the category and store labels lead to, from the deal API; null without one. */
  categoryPath?: string | null;
  storePath?: string | null;
}

export type DiscoveryPreset = "today" | "trending" | "drops" | "liked" | null;

interface FilterState {
  search: string;
  category: string | null;
  store: string | null;
  minDiscount: number | null;
  sortBy: "newest" | "popular" | "discount";
  region: DealRegion;
  discoveryPreset: DiscoveryPreset;
  /** The category or store address whose filter is on; see useFeedRoute. */
  feedPath: string | null;

  setSearch: (search: string) => void;
  setCategory: (category: string | null) => void;
  setStore: (store: string | null) => void;
  setMinDiscount: (minDiscount: number | null) => void;
  setSortBy: (sortBy: "newest" | "popular" | "discount") => void;
  setRegion: (region: DealRegion) => void;
  toggleRegion: () => void;
  setDiscoveryPreset: (preset: DiscoveryPreset) => void;
  resetFilters: () => void;
}

export const useFilterStore = create<FilterState>()(
  persist(
    (set) => ({
      search: "",
      category: null,
      store: null,
      minDiscount: null,
      sortBy: "newest",
      region: "INDIA",
      discoveryPreset: null,
      feedPath: null,

      setSearch: (search) => set({ search }),
      setCategory: (category) => set({ category }),
      setStore: (store) => set({ store }),
      setMinDiscount: (minDiscount) => set({ minDiscount }),
      setSortBy: (sortBy) => set({ sortBy }),
      setRegion: (region) => set({ region }),
      toggleRegion: () =>
        set((state) => ({
          region: getNextRegion(state.region),
        })),
      setDiscoveryPreset: (preset) => set({ discoveryPreset: preset }),
      resetFilters: () =>
        set({
          search: "",
          category: null,
          store: null,
          minDiscount: null,
          sortBy: "newest",
          discoveryPreset: null,
          // Keep region on reset
        }),
    }),
    {
      name: "deal-filters",
      partialize: (state) => ({ region: state.region }), // Only persist region
    },
  ),
);

export default useFilterStore;
