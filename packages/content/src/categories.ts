export const CATEGORIES_SLOT = "public-categories";
export const CATEGORIES_DATA = "public-categories-data";

export interface PublicCategory {
  id: string;
  name: string;
  slug: string;
  dealCount: number;
}

// Category gradients and icons used by the /categories page.
export const CATEGORY_STYLES: Record<string, { gradient: string; emoji: string }> = {
  electronics: { gradient: "from-blue-500 to-cyan-400", emoji: "💻" },
  fashion: { gradient: "from-pink-500 to-rose-400", emoji: "👕" },
  gaming: { gradient: "from-purple-500 to-indigo-400", emoji: "🎮" },
  "home-kitchen": { gradient: "from-amber-500 to-orange-400", emoji: "🏠" },
  beauty: { gradient: "from-pink-400 to-fuchsia-400", emoji: "💄" },
  "food-groceries": { gradient: "from-green-500 to-emerald-400", emoji: "🍕" },
  "mobile-accessories": { gradient: "from-indigo-500 to-violet-400", emoji: "📱" },
  "books-stationery": { gradient: "from-lime-500 to-green-400", emoji: "📚" },
  travel: { gradient: "from-sky-500 to-blue-400", emoji: "✈️" },
  other: { gradient: "from-gray-500 to-slate-400", emoji: "📦" },
};

export const CATEGORY_TILE_CLASS =
  "group relative aspect-square rounded-2xl overflow-hidden shadow-lg transition-[scale,box-shadow] hover:scale-105 hover:shadow-xl dark:bg-card dark:ring-1 dark:ring-inset dark:ring-border";
export const CATEGORY_CONTENT_CLASS =
  "relative h-full flex flex-col items-center justify-center p-4 text-white dark:text-foreground";
export const CATEGORY_NAME_CLASS = "font-semibold text-center text-sm md:text-base";
export const CATEGORY_COUNT_CLASS = "mt-1 text-xs opacity-80 dark:text-foreground/75 dark:opacity-100";
export const CATEGORY_HOVER_CLASS =
  "absolute inset-0 bg-black/10 opacity-0 group-hover:opacity-100 transition-opacity";

export function categoryGradientClass(slug: string) {
  const style = CATEGORY_STYLES[slug] || CATEGORY_STYLES.other;
  return `absolute inset-0 bg-gradient-to-br ${style.gradient} opacity-90 dark:opacity-18`;
}

export function categoryHref(slug: string) {
  return `/?category=${slug}`;
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

/** Server markup for the category grid. Matches the React tiles in Categories.tsx. */
export function renderCategoryTiles(categories: PublicCategory[]): string {
  if (categories.length === 0) {
    return '<p class="col-span-full text-center text-muted-foreground">No categories found</p>';
  }
  return categories.map((category) => {
    const count = category.dealCount > 0
      ? `<span class="${CATEGORY_COUNT_CLASS}">${category.dealCount} deals</span>`
      : "";
    return `<a class="${CATEGORY_TILE_CLASS}" href="${escapeHtml(categoryHref(category.slug))}">` +
      `<div class="${escapeHtml(categoryGradientClass(category.slug))}"></div>` +
      `<div class="${CATEGORY_CONTENT_CLASS}"><h3 class="${CATEGORY_NAME_CLASS}">${escapeHtml(category.name)}</h3>${count}</div>` +
      `<div class="${CATEGORY_HOVER_CLASS}"></div></a>`;
  }).join("");
}

export const CATEGORY_GRID_CLASS = "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4";
const CATEGORY_SKELETON_COUNT = 10;

/** The loading grid, unchanged from the original Skeleton tiles. */
export function renderCategorySkeleton(): string {
  return '<div data-slot="skeleton" class="bg-accent animate-pulse aspect-square rounded-2xl"></div>'
    .repeat(CATEGORY_SKELETON_COUNT);
}
