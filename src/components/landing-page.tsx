"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState, type PointerEvent } from "react";
import { DEMO_PRESETS } from "@/lib/demo-presets";
import { EASE_SMOOTH } from "@/lib/ease";
import { BorderBeam } from "./border-beam";
import { IconCheck } from "./icons";
import { ExpandingArrowCta } from "./motion/expanding-arrow-cta";
import { Magnetic } from "./motion/magnetic";
import { SplitFlap } from "./motion/split-flap";
import { TextReveal } from "./motion/text-reveal";
import { PerspectiveMultiplaneHero } from "./perspective-multiplane-hero";
import { SurveySeam } from "./survey-seam";

const JOURNEY_STEPS = [
  {
    step: "Step 1",
    title: "Add a photo and drop a pin",
    detail:
      "Upload a street photo from your phone or try one of our local examples. Add a short note or voice memo and adjust the pin if the curb is hard to describe.",
    note: "No account or login needed.",
  },
  {
    step: "Step 2",
    title: "Check which office handles it",
    detail:
      "CivicRoute checks whether the spot belongs to your city, county, state DOT, a utility company, or a neighborhood HOA anywhere in the US, and flags if a neighbor already reported it nearby.",
    note: "Borderline locations pause for review.",
  },
  {
    step: "Step 3",
    title: "Review and send your report",
    detail:
      "Read the summary, priority label, and recipient before you submit. Track every submitted report inside the neighborhood map and Activity page.",
    note: "Confirm existing reports instead of duplicating.",
  },
] as const;

export function LandingPage() {
  const [activeId, setActiveId] = useState<string>(DEMO_PRESETS[0].id);
  const reduceMotion = useReducedMotion();
  const selectedPreset =
    DEMO_PRESETS.find((preset) => preset.id === activeId) ?? DEMO_PRESETS[0];

  const handleCardSpotlight = (e: PointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--cx", `${(e.clientX - rect.left).toFixed(1)}px`);
    el.style.setProperty("--cy", `${(e.clientY - rect.top).toFixed(1)}px`);
  };

  return (
    <>
      <PerspectiveMultiplaneHero />

      <SurveySeam label="01 / Process" />

      {/* How CivicRoute works */}
      <section
        id="how-it-works"
        aria-labelledby="how-it-works-heading"
        className="space-y-6 scroll-mt-24"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <h2
            id="how-it-works-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]"
          >
            <TextReveal
              text="How CivicRoute works"
              as="span"
              whileInView
              once
              stagger={0.05}
              blur={8}
              yOffset="28%"
            />
          </h2>
          <p className="max-w-sm text-sm text-[var(--muted)]">
            Filing a complaint is easy. Knowing who maintains that patch of asphalt,
            gate, or drain is the hard part.
          </p>
        </div>

        <div className="relative">
          {/* Animated horizontal SVG dashed connector + traveling signal dot */}
          <div
            aria-hidden="true"
            className="hidden md:block pointer-events-none absolute left-[12%] right-[12%] top-1/2 -translate-y-1/2 h-[12px] z-0"
          >
            <svg
              className="h-full w-full overflow-visible"
              preserveAspectRatio="none"
              viewBox="0 0 100 12"
            >
              <line
                x1="0"
                y1="6"
                x2="100"
                y2="6"
                stroke="var(--brand)"
                strokeWidth="2"
                strokeDasharray="6 6"
                strokeOpacity="0.5"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>

          <div className="cr-steps-grid relative z-10">
            {JOURNEY_STEPS.map((item, idx) => (
              <article
                key={item.step}
                data-stagger-item=""
                data-stagger-index={String(idx)}
                onPointerMove={handleCardSpotlight}
                className="cr-process-card cr-spotlight-card flex h-full w-full min-w-0 flex-col justify-between gap-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 hover:border-[var(--brand)]"
              >
                <div className="relative z-10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="cr-process-badge text-xs font-semibold text-[var(--brand)]">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold leading-snug text-[var(--ink)]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[var(--muted)] leading-relaxed">
                    {item.detail}
                  </p>
                </div>
                <div className="relative z-10 border-t border-[var(--border)] pt-3 text-xs font-medium text-[var(--ink)]">
                  {item.note}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <SurveySeam label="02 / Routing" />

      {/* How routing splits across offices */}
      <section
        id="examples"
        aria-labelledby="examples-heading"
        className="space-y-5 scroll-mt-24"
      >
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2
            id="examples-heading"
            className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]"
          >
            <TextReveal
              text="How routing splits across offices"
              as="span"
              whileInView
              once
              stagger={0.05}
              blur={8}
              yOffset="28%"
            />
          </h2>
          <span className="text-sm text-[var(--muted)]">
            Select an example to see where it is sent
          </span>
        </div>

        <div className="cr-scenario-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {DEMO_PRESETS.map((preset, idx) => {
            const active = activeId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                data-stagger-item=""
                data-stagger-index={String(idx)}
                onClick={() => setActiveId(preset.id)}
                className={`relative group flex flex-col overflow-hidden rounded-xl border text-left transition-[transform,border-color,background-color] duration-150 ease-out hover:-translate-y-[3px] ${
                  active
                    ? "border-transparent bg-[var(--city-bg)] text-[var(--city-fg)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)]"
                }`}
              >
                {active && <span aria-hidden="true" className="cr-active-ring" />}
                <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-[var(--border)] bg-[var(--subtle)]">
                  <img
                    src={preset.imageUrl}
                    alt={preset.imageAlt}
                    width={400}
                    height={250}
                    className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04]"
                  />
                  {active && (
                    <span className="cr-active-pill-pop absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--accent-fg)]">
                      <IconCheck className="w-2.5 h-2.5" />
                      Active
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col justify-between p-3.5 gap-1">
                  <span className="text-sm font-bold">{preset.label}</span>
                  <span
                    className={`text-xs ${
                      active ? "text-[var(--city-fg)] font-medium" : "text-[var(--muted)]"
                    }`}
                  >
                    {preset.routeHint}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        <article
          aria-live="polite"
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6 space-y-5"
        >
          {/* Mounted stably across preset switches so SplitFlap tiles cascade mechanically */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-[var(--border)] pb-4">
            <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--muted)]">
              Assigned office
            </span>
            <div className="overflow-x-auto max-w-full pb-0.5">
              <SplitFlap
                value={selectedPreset.routeHint.trim()}
                length={selectedPreset.routeHint.trim().length}
                align="left"
                className="text-[13px] sm:text-sm"
                tileClassName="w-[15px] sm:w-[19px] h-[24px] sm:h-[28px]"
              />
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={selectedPreset.id}
              initial={reduceMotion ? { opacity: 0 } : { x: 12, opacity: 0 }}
              animate={{
                x: 0,
                opacity: 1,
                transition: { duration: reduceMotion ? 0 : 0.26, ease: EASE_SMOOTH },
              }}
              exit={
                reduceMotion
                  ? { opacity: 0 }
                  : { x: -10, opacity: 0, transition: { duration: 0.14 } }
              }
              className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center"
            >
            <div className="group lg:col-span-5 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--subtle)] aspect-[16/10]">
              <img
                src={selectedPreset.imageUrl}
                alt={selectedPreset.imageAlt}
                width={640}
                height={400}
                className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
              />
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink)]">
                  {selectedPreset.priorityLabel}
                </span>
              </div>

              <div className="space-y-1">
                <h3 className="text-xl font-bold text-[var(--ink)]">
                  {selectedPreset.label}
                </h3>
                <p className="text-xs text-[var(--muted)]">{selectedPreset.address}</p>
              </div>

              <dl className="cr-grid-even border-t border-[var(--border)] pt-3.5 text-sm">
                <div className="space-y-1">
                  <dt className="text-xs font-semibold text-[var(--muted)]">
                    What the resident sees
                  </dt>
                  <dd className="text-[var(--ink)] leading-relaxed">
                    {selectedPreset.description}
                  </dd>
                </div>
                <div className="cr-callout-border space-y-1">
                  <dt className="text-xs font-semibold text-[var(--muted)]">
                    Why it goes to {selectedPreset.routeHint}
                  </dt>
                  <dd className="text-[var(--ink)] leading-relaxed">
                    {selectedPreset.whyRouted}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Magnetic strength={0.2}>
                  <Link
                    href={`/report?preset=${selectedPreset.id}`}
                    className="cr-btn cr-cta-nudge cr-btn-shimmer inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-5 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
                  >
                    <span>Try this example in report form</span>
                    <span aria-hidden="true" className="cr-cta-arrow">→</span>
                  </Link>
                </Magnetic>
                <Link
                  href="/map"
                  className="cr-btn cr-lift inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors"
                >
                  View neighborhood map
                </Link>
              </div>
            </div>
          </motion.div>
          </AnimatePresence>
        </article>
      </section>

      <SurveySeam label="03 / Start" />

      {/* Closing action band (#15 top 3px gradient shimmer) */}
      <section
        aria-labelledby="start-action-heading"
        className="group relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6"
      >
        <div
          aria-hidden="true"
          className="cr-cta-top-shimmer pointer-events-none absolute inset-x-0 top-0"
        />
        <BorderBeam active />
        <div className="relative z-10 space-y-2 max-w-xl">
          <h2
            id="start-action-heading"
            className="text-2xl font-bold tracking-tight text-[var(--ink)]"
          >
            <TextReveal
              text="Ready to submit a report?"
              as="span"
              whileInView
              once
              stagger={0.05}
              blur={8}
              yOffset="28%"
            />
          </h2>
          <p className="text-sm text-[var(--muted)] leading-relaxed">
            File a new report with a photo, check the neighborhood map to confirm an open
            issue nearby, or add CivicRoute to your phone home screen for quicker reporting.
          </p>
        </div>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center flex-wrap gap-3 shrink-0">
          <ExpandingArrowCta href="/report" variant="brand">
            Open report form
          </ExpandingArrowCta>
          <Magnetic strength={0.2}>
            <Link
              href="/map"
              className="cr-btn cr-lift inline-flex min-h-[48px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors"
            >
              View neighborhood map
            </Link>
          </Magnetic>
          <Magnetic strength={0.2}>
            <Link
              href="/install"
              className="cr-btn cr-lift inline-flex min-h-[48px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors"
            >
              Install app
            </Link>
          </Magnetic>
        </div>
      </section>
    </>
  );
}
