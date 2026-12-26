import Link from "next/link";
import { PotholePatrolGame } from "@/components/pothole-patrol-game";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="space-y-1.5 border-b border-[var(--border)] pb-5">
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
          404 · Road closed
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
          Looks like this road hit a dead end.
        </h1>
        <p className="text-sm text-[var(--muted)]">
          Oh, so sorry about that! While our crew gets this street patched up, play a quick
          round of Road Crew Run.
        </p>
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <PotholePatrolGame mode="full" />
      </section>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Link
          href="/"
          className="cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
        >
          Back to home
        </Link>
        <Link
          href="/report"
          className="cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
        >
          Report a real issue
        </Link>
        <Link
          href="/map"
          className="cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
        >
          View neighborhood map
        </Link>
      </div>
    </div>
  );
}
