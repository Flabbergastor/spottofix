import {
  formatEntityTypeLabel,
  formatSeverityLabel,
  formatStatusLabel,
  type EntityType,
  type Severity,
  type TicketStatus,
} from "@/lib/types";
import { IconAlert, IconCheck, IconRoute } from "./icons";

export function EntityBadge({
  entityType,
  label,
}: {
  entityType: EntityType | string;
  label?: string;
}) {
  const styles =
    entityType === "hoa"
      ? "bg-[var(--hoa-bg)] text-[var(--hoa-fg)] border-[var(--hoa-border)]"
      : entityType === "state_dot" || entityType === "utility"
        ? "bg-[var(--dot-bg)] text-[var(--dot-fg)] border-[var(--dot-border)]"
        : "bg-[var(--city-bg)] text-[var(--city-fg)] border-[var(--city-border)]";

  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold border ${styles}`}
      title={label || formatEntityTypeLabel(entityType)}
    >
      <IconRoute className="w-3.5 h-3.5 shrink-0" />
      <span className="truncate">{label || formatEntityTypeLabel(entityType)}</span>
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: Severity | string }) {
  const styles =
    severity === "safety_hazard"
      ? "bg-[var(--hazard-bg)] text-[var(--hazard-fg)] border-[var(--hazard-border)]"
      : severity === "urgent"
        ? "bg-[var(--urgent-bg)] text-[var(--urgent-fg)] border-[var(--urgent-border)]"
        : "bg-[var(--subtle)] text-[var(--ink)] border-[var(--border)]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold border ${styles}`}
    >
      {(severity === "safety_hazard" || severity === "urgent") && (
        <IconAlert className="w-3.5 h-3.5 shrink-0" />
      )}
      <span>{formatSeverityLabel(severity)}</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: TicketStatus | string }) {
  const morphClass =
    "cr-badge-pop transition-[background-color,color,border-color] duration-[220ms] ease-out";

  if (status === "pending_confirmations") {
    return (
      <span
        key={status}
        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold border bg-[var(--pending-bg)] text-[var(--pending-fg)] border-[var(--pending-border)] ${morphClass}`}
      >
        <span
          aria-hidden="true"
          className="inline-block h-2 w-2 rounded-full bg-[var(--pending-bar)]"
        />
        <span>{formatStatusLabel(status)}</span>
      </span>
    );
  }

  if (status === "needs_verification") {
    return (
      <span
        key={status}
        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold border bg-[var(--hazard-bg)] text-[var(--hazard-fg)] border-[var(--hazard-border)] ${morphClass}`}
      >
        <IconAlert className="w-3.5 h-3.5 shrink-0" />
        <span>{formatStatusLabel(status)}</span>
      </span>
    );
  }

  if (status === "in_progress") {
    return (
      <span
        key={status}
        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold border bg-[var(--urgent-bg)] text-[var(--urgent-fg)] border-[var(--urgent-border)] ${morphClass}`}
      >
        <span
          aria-hidden="true"
          className="inline-block h-2 w-2 rounded-full bg-[var(--progress-solid-bg)]"
        />
        <span>{formatStatusLabel(status)}</span>
      </span>
    );
  }

  if (status === "resolved") {
    return (
      <span
        key={status}
        className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold border bg-[var(--resolved-bg)] text-[var(--resolved-fg)] border-[var(--resolved-border)] ${morphClass}`}
      >
        <IconCheck className="w-3.5 h-3.5 shrink-0" />
        <span>{formatStatusLabel(status)}</span>
      </span>
    );
  }

  return (
    <span
      key={status}
      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold border bg-[var(--city-bg)] text-[var(--city-fg)] border-[var(--city-border)] ${morphClass}`}
    >
      <IconCheck className="w-3.5 h-3.5 shrink-0" />
      <span>{formatStatusLabel(status)}</span>
    </span>
  );
}

export function VerifiedBadge({ label = "Verified resident" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border bg-[var(--dot-bg)] text-[var(--dot-fg)] border-[var(--dot-border)]">
      <IconCheck className="w-3 h-3 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function RedactedBadge({ count }: { count?: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-semibold border bg-[var(--subtle)] text-[var(--ink)] border-[var(--border-strong)]">
      <span>
        Privacy blurred{count && count > 0 ? ` (${count})` : ""}
      </span>
    </span>
  );
}
