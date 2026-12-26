import Link from "next/link";
import { StatusBadge } from "@/components/badges";
import { IconAlert, IconCheck } from "@/components/icons";

export const dynamic = "force-dynamic";

export default async function TicketUpdatedPage({
  searchParams,
}: {
  searchParams: Promise<{
    code?: string;
    status?: string;
    entity?: string;
    title?: string;
    error?: string;
  }>;
}) {
  const params = await searchParams;
  const hasError = Boolean(params.error);

  return (
    <section className="mx-auto max-w-xl py-8">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-5 text-center">
        {hasError ? (
          <>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--hazard-bg)] text-[var(--hazard-fg)] border border-[var(--hazard-border)]">
              <IconAlert className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-[var(--ink)]">
              Status link could not be verified
            </h1>
            <p className="text-sm text-[var(--muted)]">
              This magic link may be malformed, expired, or referencing a missing report.
            </p>
          </>
        ) : (
          <>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--city-bg)] text-[var(--city-fg)] border border-[var(--city-border)]">
              <IconCheck className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <p className="font-mono text-xs font-semibold text-[var(--brand)]">
                {params.code || "Report updated"}
              </p>
              <h1 className="text-2xl font-bold text-[var(--ink)]">
                Live status updated
              </h1>
              {params.title && (
                <p className="text-sm font-medium text-[var(--ink)]">{params.title}</p>
              )}
              <p className="text-xs text-[var(--muted)]">
                Updated via one-click email magic link for {params.entity || "assigned office"}.
              </p>
            </div>
            {params.status && (
              <div className="flex justify-center">
                <StatusBadge status={params.status} />
              </div>
            )}
          </>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2 border-t border-[var(--border)]">
          <Link
            href="/map"
            className="cr-lift inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand)] px-5 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
          >
            View live map
          </Link>
          <Link
            href="/activity"
            className="cr-lift inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
          >
            Open Activity
          </Link>
        </div>
      </div>
    </section>
  );
}
