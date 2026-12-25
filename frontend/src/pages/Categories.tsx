import type { CSSProperties } from "react";
import { LayoutGrid } from "lucide-react";
import { Link } from "react-router-dom";
import {
  CATEGORIES_SLOT,
  CATEGORY_ART_CLASS,
  CATEGORY_COUNT_CLASS,
  CATEGORY_GRID_CLASS,
  CATEGORY_NAME_CLASS,
  CATEGORY_TILE_CLASS,
  categoryArt,
  categoryCount,
  categoryHref,
  categoryStyle,
  renderCategorySkeleton,
} from "@savekaro/content/categories";

import { EmptyState, PageHeader } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { useCategories } from "@/hooks/useDeals";
import { usePageMeta } from "@/hooks/usePageMeta";

export function Categories() {
  usePageMeta({
    title: "Browse Categories",
    description:
      "Browse SaveKaro deal categories including electronics, fashion, gaming, beauty, food, books, travel, and more.",
  });

  const { data: categories = [], isLoading, isError } = useCategories();

  return (
    <PageShell width="wide">
      <PageHeader icon={LayoutGrid} accent="trending" title="Browse Categories" />

      {/* The server fills the loading grid with the same tiles. */}
      {isLoading ? (
        <div
          id={CATEGORIES_SLOT}
          className={CATEGORY_GRID_CLASS}
          dangerouslySetInnerHTML={{ __html: renderCategorySkeleton() }}
        />
      ) : categories.length === 0 ? (
        <EmptyState
          className="page-panel"
          role={isError ? "alert" : undefined}
          icon={LayoutGrid}
          accent="trending"
          title={isError ? "We couldn't load the categories" : "No categories found"}
          body={isError ? "Please try again later." : undefined}
        />
      ) : (
        <div id={CATEGORIES_SLOT} className={CATEGORY_GRID_CLASS}>
          {categories.map((cat) => {
            const { tint } = categoryStyle(cat.slug);
            return (
              <Link
                key={cat.id}
                to={categoryHref(cat.slug)}
                className={CATEGORY_TILE_CLASS}
                style={{ "--tint": tint } as CSSProperties}
              >
                <h3 className={CATEGORY_NAME_CLASS}>
                  {cat.name}
                  {cat.dealCount > 0 ? (
                    <span className={CATEGORY_COUNT_CLASS}>{categoryCount(cat.dealCount)}</span>
                  ) : null}
                </h3>
                <img
                  className={CATEGORY_ART_CLASS}
                  data-slug={cat.slug}
                  src={categoryArt(cat.slug)}
                  alt=""
                  decoding="async"
                />
              </Link>
            );
          })}
        </div>
      )}
    </PageShell>
  );
}

export default Categories;
