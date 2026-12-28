import type { LucideIcon } from "lucide-react";
import { IconTile, type Accent } from "@/components/layout/page-kit";

export function SectionTitle({
  children,
  icon,
  accent,
}: {
  children: string;
  icon?: LucideIcon;
  accent?: Accent;
}) {
  return (
    <h2 className="content-title">
      {icon ? <IconTile icon={icon} accent={accent} size="sm" /> : null}
      <span>{children}</span>
    </h2>
  );
}
