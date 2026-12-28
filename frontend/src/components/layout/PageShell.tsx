import type { ReactNode } from "react";
import type { To } from "react-router-dom";
import Header from "@/components/layout/Header";
import { PageBackButton } from "@/components/navigation/PageBackButton";
import { useFilterStore } from "@/store/filterStore";

interface PageShellProps {
  children: ReactNode;
  width?: "narrow" | "default" | "wide";
  /** Where Back goes. Home by default; `onBack` replaces the link. */
  backTo?: To;
  onBack?: () => void;
}

export function PageShell({ children, width = "default", backTo = "/", onBack }: PageShellProps) {
  const resetFilters = useFilterStore((state) => state.resetFilters);

  return (
    <div className="page-shell">
      <Header />
      <main className="page-main" data-width={width}>
        {onBack ? (
          <PageBackButton onClick={onBack} />
        ) : (
          <PageBackButton to={backTo} onClick={resetFilters} />
        )}
        {children}
      </main>
    </div>
  );
}
