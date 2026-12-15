import { Link } from "react-router-dom";
import { PageBackButton } from "@/components/navigation/PageBackButton";
import {
  CATEGORIES_SLOT,
  CATEGORY_CONTENT_CLASS,
  CATEGORY_COUNT_CLASS,
  CATEGORY_GRID_CLASS,
  CATEGORY_HOVER_CLASS,
  CATEGORY_NAME_CLASS,
  CATEGORY_TILE_CLASS,
  categoryGradientClass,
  categoryHref,
  renderCategorySkeleton,
} from "@savekaro/content/categories";

import Header from "@/components/layout/Header";
import { useCategories } from "@/hooks/useDeals";
import { usePageMeta } from "@/hooks/usePageMeta";

export function Categories() {
  usePageMeta({
    title: "Browse Categories",
    description:
      "Browse SaveKaro deal categories including electronics, fashion, gaming, beauty, food, books, travel, and more.",
  });

  const { data: categories = [], isLoading, isError, error } = useCategories();

  return (
    <div className="min-h-screen bg-background">
      <div>
        {/* Header */}
        <Header />

        {/* Main Content */}
        <main className="px-4 md:px-8 py-6 pb-24 md:pb-8">
          {/* Back button */}
          <PageBackButton to="/" className="mb-6" />

          <h1 className="text-3xl font-bold mb-2">Browse Categories</h1>
          <p className="text-muted-foreground mb-8">
            Find the best deals across all categories
          </p>

          {/* Error State */}
          {isError && (
            <div className="text-red-500 mb-4">
              Error loading categories: {(error as Error)?.message}
            </div>
          )}

          {/* Category Grid. The server fills the loading grid with the same tiles. */}
          {isLoading ? (
            <div
              id={CATEGORIES_SLOT}
              className={CATEGORY_GRID_CLASS}
              dangerouslySetInnerHTML={{ __html: renderCategorySkeleton() }}
            />
          ) : (
            <div id={CATEGORIES_SLOT} className={CATEGORY_GRID_CLASS}>
              {categories.length === 0 ? (
                <p className="col-span-full text-center text-muted-foreground">
                  No categories found
                </p>
              ) : (
                categories.map((cat) => (
                  <Link
                    key={cat.id}
                    to={categoryHref(cat.slug)}
                    className={CATEGORY_TILE_CLASS}
                  >
                    {/* Gradient Background */}
                    <div className={categoryGradientClass(cat.slug)} />

                    {/* Content */}
                    <div className={CATEGORY_CONTENT_CLASS}>
                      <h3 className={CATEGORY_NAME_CLASS}>{cat.name}</h3>
                      {cat.dealCount > 0 && (
                        <span className={CATEGORY_COUNT_CLASS}>
                          {cat.dealCount} deals
                        </span>
                      )}
                    </div>

                    {/* Hover overlay */}
                    <div className={CATEGORY_HOVER_CLASS} />
                  </Link>
                ))
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default Categories;
