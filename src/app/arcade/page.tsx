import type { Metadata } from "next";
import Link from "next/link";
import { PotholePatrolGame } from "@/components/pothole-patrol-game";

export const metadata: Metadata = {
  title: "Road Crew Arcade | CivicRoute",
  description: "Hidden break-room mini-game inside CivicRoute.",
};

export default function ArcadePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <section className="space-y-1.5 border-b border-[var(--border)] pb-5">
        <p className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--brand)]">
          Hidden break room
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
          Road Crew Arcade
        </h1>
        <p className="text-sm text-[var(--muted)]">
          You found the secret break-room page. Dodge potholes and orange cones along the
          corridor, grab emerald civic badges, and beat your local high score.
        </p>
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <PotholePatrolGame mode="full" />
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--subtle)] p-5 space-y-3">
        <h2 className="text-sm font-bold text-[var(--ink)]">Controls &amp; scoring</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 space-y-0.5">
            <dt className="font-semibold text-[var(--ink)]">Jump / Start</dt>
            <dd className="text-[var(--muted)]">Space, Arrow Up, W, or click/tap the road.</dd>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 space-y-0.5">
            <dt className="font-semibold text-[var(--ink)]">Route badge</dt>
            <dd className="text-[var(--muted)]">Collect floating emerald + tokens for +10 points.</dd>
          </div>
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 space-y-0.5">
            <dt className="font-semibold text-[var(--ink)]">Pause</dt>
            <dd className="text-[var(--muted)]">Press P or click Pause anytime during a run.</dd>
          </div>
        </dl>
      </section>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Link
          href="/"
          className="cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
        >
          Back to home
        </Link>
        <Link
          href="/report"
          className="cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]"
        >
          Report an issue
        </Link>
        <Link
          href="/map"
          className="cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
        >
          Neighborhood map
        </Link>
      </div>
    </div>
  );
}
