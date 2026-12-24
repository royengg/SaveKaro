import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** The homepage discovery accents, plus the neutral ink finish. */
export type Accent = "today" | "trending" | "drops" | "liked" | "ink";

export function IconTile({
  icon: Icon,
  accent = "ink",
  size,
}: {
  icon: LucideIcon;
  accent?: Accent;
  size?: "sm" | "lg";
}) {
  return (
    <span className="icon-tile" data-preset={accent} data-size={size} aria-hidden="true">
      <Icon strokeWidth={2} />
    </span>
  );
}

/** Two cards fanned behind an icon tile. */
export function FannedCards({ icon, accent }: { icon: LucideIcon; accent?: Accent }) {
  return (
    <div className="page-empty-art" aria-hidden="true">
      <span className="page-empty-card" />
      <span className="page-empty-card" />
      <IconTile icon={icon} accent={accent} size="lg" />
    </div>
  );
}

export function PageHeader({
  icon,
  accent,
  title,
  meta,
  action,
}: {
  icon: LucideIcon;
  accent?: Accent;
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="page-header">
      <IconTile icon={icon} accent={accent} size="lg" />
      <div className="page-header-copy">
        <h1>{title}</h1>
        {meta ? <p className="page-header-meta">{meta}</p> : null}
      </div>
      {action}
    </header>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: ReactNode }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  const selected = options.findIndex((option) => option.value === value);

  return (
    <div
      role="group"
      aria-label={label}
      className={cn("page-segmented", className)}
      style={{ "--segments": options.length, "--segment": selected } as CSSProperties}
    >
      {selected >= 0 ? <span className="page-segmented-thumb" aria-hidden="true" /> : null}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  accent,
  title,
  body,
  action,
  as: Heading = "h2",
  role,
  className,
}: {
  icon: LucideIcon;
  accent?: Accent;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  as?: "h1" | "h2";
  role?: "alert" | "status";
  className?: string;
}) {
  return (
    <div className={cn("page-empty", className)} role={role}>
      <FannedCards icon={icon} accent={accent} />
      <Heading>{title}</Heading>
      {body ? <p>{body}</p> : null}
      {action ? <div className="page-empty-action">{action}</div> : null}
    </div>
  );
}
