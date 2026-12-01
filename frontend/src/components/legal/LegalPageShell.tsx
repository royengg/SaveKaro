import type { ReactNode } from "react";
import { PageBackButton } from "@/components/navigation/PageBackButton";
import Header from "@/components/layout/Header";
import { useFilterStore } from "@/store/filterStore";
import { usePageMeta } from "@/hooks/usePageMeta";

interface LegalPageShellProps {
  title: string;
  summary: string;
  lastUpdated: string;
  canonicalPath?: string;
  children: ReactNode;
}

export function LegalPageShell({
  title,
  summary,
  lastUpdated,
  canonicalPath,
  children,
}: LegalPageShellProps) {
  const { resetFilters } = useFilterStore();
  usePageMeta({ title, description: summary, canonicalPath, lastUpdated });

  return (
    <div className="min-h-screen bg-background">
      <Header />

      <main className="mx-auto w-full max-w-4xl px-4 py-6 pb-24 md:pb-10">
        <PageBackButton to="/" onClick={resetFilters} className="mb-6" />

        <section className="rounded-2xl border bg-card p-5 md:p-8">
          <header className="border-b pb-5">
            <h1 className="text-2xl font-bold md:text-3xl">{title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              {summary}
            </p>
            <p className="mt-3 text-xs uppercase tracking-wide text-muted-foreground">
              Last updated: {lastUpdated}
            </p>
          </header>

          <div className="space-y-7 pt-6 text-sm leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
            {children}
          </div>
        </section>
      </main>
    </div>
  );
}

export default LegalPageShell;
