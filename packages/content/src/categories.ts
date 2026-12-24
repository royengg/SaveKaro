export const CATEGORIES_SLOT = "public-categories";
export const CATEGORIES_DATA = "public-categories-data";

export interface PublicCategory {
  id: string;
  name: string;
  slug: string;
  dealCount: number;
}

// Icon and tint for each category tile. Tints match the homepage category chips.
export const CATEGORY_STYLES: Record<string, { tint: string; emoji: string }> = {
  electronics: { tint: "#3B82F6", emoji: "💻" },
  fashion: { tint: "#EC4899", emoji: "👕" },
  gaming: { tint: "#8B5CF6", emoji: "🎮" },
  "home-kitchen": { tint: "#F59E0B", emoji: "🏠" },
  beauty: { tint: "#F472B6", emoji: "💄" },
  "food-groceries": { tint: "#10B981", emoji: "🍕" },
  "mobile-accessories": { tint: "#6366F1", emoji: "📱" },
  "books-stationery": { tint: "#84CC16", emoji: "📚" },
  travel: { tint: "#0EA5E9", emoji: "✈️" },
  other: { tint: "#6B7280", emoji: "📦" },
};

export const CATEGORY_TILE_CLASS = "category-tile";
export const CATEGORY_ECHO_CLASS = "category-tile-echo";
export const CATEGORY_ICON_CLASS = "category-tile-icon";
export const CATEGORY_NAME_CLASS = "category-tile-name";
export const CATEGORY_COUNT_CLASS = "category-tile-count";

export function categoryStyle(slug: string) {
  return CATEGORY_STYLES[slug] || CATEGORY_STYLES.other;
}

export function categoryCount(dealCount: number) {
  return `${dealCount.toLocaleString("en-IN")} deals`;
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
    const { tint, emoji } = categoryStyle(category.slug);
    const count = category.dealCount > 0
      ? `<span class="${CATEGORY_COUNT_CLASS}">${categoryCount(category.dealCount)}</span>`
      : "";
    return `<a class="${CATEGORY_TILE_CLASS}" style="--tint:${tint}" href="${escapeHtml(categoryHref(category.slug))}">` +
      `<span class="${CATEGORY_ECHO_CLASS}" aria-hidden="true">${emoji}</span>` +
      `<span class="${CATEGORY_ICON_CLASS}" aria-hidden="true">${emoji}</span>` +
      `<h3 class="${CATEGORY_NAME_CLASS}">${escapeHtml(category.name)}${count}</h3></a>`;
  }).join("");
}

export const CATEGORY_GRID_CLASS = "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 md:gap-4";
const CATEGORY_SKELETON_COUNT = 10;

/** The loading grid, sized like the real tiles. */
export function renderCategorySkeleton(): string {
  return '<div data-slot="skeleton" class="bg-accent animate-pulse min-h-[168px] md:min-h-[188px] rounded-[20px]"></div>'
    .repeat(CATEGORY_SKELETON_COUNT);
}
