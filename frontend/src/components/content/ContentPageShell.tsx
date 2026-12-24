import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { NavLink } from "react-router-dom";
import { IconTile, type Accent } from "@/components/layout/page-kit";
import { PageShell } from "@/components/layout/PageShell";
import { usePageMeta } from "@/hooks/usePageMeta";

interface ContentQuickLink {
  to: string;
  label: string;
}

interface ContentPageShellProps {
  title: string;
  summary: string;
  icon: LucideIcon;
  accent?: Accent;
  lastUpdated?: string;
  canonicalPath?: string;
  quickLinks?: ContentQuickLink[];
  children: ReactNode;
}

export function ContentPageShell({
  title,
  summary,
  icon,
  accent,
  lastUpdated,
  canonicalPath,
  quickLinks = [],
  children,
}: ContentPageShellProps) {
  usePageMeta({ title, description: summary, canonicalPath, lastUpdated });

  return (
    <PageShell>
      <header className="content-header">
        <IconTile icon={icon} accent={accent} size="lg" />
        <h1>{title}</h1>
        <p className="content-summary">{summary}</p>
        {lastUpdated ? <p className="content-date">Updated {lastUpdated}</p> : null}
      </header>

      {quickLinks.length > 0 ? (
        <nav className="content-tabs scrollbar-hide" aria-label="Related pages">
          {quickLinks.map((link) => (
            <NavLink key={link.to} to={link.to} end>
              {link.label}
            </NavLink>
          ))}
        </nav>
      ) : null}

      <div className="content-body">{children}</div>
    </PageShell>
  );
}

export default ContentPageShell;
