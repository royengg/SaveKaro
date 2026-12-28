import type { CSSProperties, ReactNode } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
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

/** Label, control and error. The control owns `id` and points at `${id}-error`. */
export function Field({
  id,
  label,
  hint,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {hint ? <span className="text-xs tabular-nums text-muted-foreground">{hint}</span> : null}
      </div>
      {children}
      {error ? <p id={`${id}-error`} className="mt-1.5 text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

export function PageLoading() {
  return (
    <div role="status" aria-label="Loading" className="grid min-h-[100dvh] place-items-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
    </div>
  );
}
