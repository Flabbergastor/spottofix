"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import type { AgentTraceStep } from "@/lib/types";
import { EASE_SMOOTH } from "@/lib/ease";

export interface TimelineItem {
  index: string;
  title: string;
  summary: string;
  extra?: string;
  status: "ok" | "warning" | "fallback" | "error" | "ready";
}

function statusLabel(status: TimelineItem["status"]): string {
  if (status === "ok" || status === "ready") return "Done";
  if (status === "error") return "Heads up";
  return "Needs a look";
}

function AnimatedCheckIcon({ delay }: { delay: number }) {
  const reduceMotion = useReducedMotion();
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <motion.path
        d="M5 12.5 10 17.5 19 7"
        initial={reduceMotion ? { pathLength: 1 } : { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={
          reduceMotion
            ? { duration: 0 }
            : { duration: 0.34, delay, ease: EASE_SMOOTH }
        }
      />
    </svg>
  );
}

/**
 * Kid-simple, animated step-by-step timeline explaining how CivicRoute checked a report.
 */
export function ExecutionTimeline({
  items,
  heading = "How we checked your report",
}: {
  items: TimelineItem[];
  heading?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  if (!items.length) return null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-[var(--ink)]">{heading}</h3>
        <span className="text-[11px] font-medium text-[var(--muted)]">
          Tap any step for more detail
        </span>
      </div>

      <ol className="relative space-y-3 pl-10">
        {/* Background track */}
        <span
          aria-hidden="true"
          className="absolute left-[14px] top-4 bottom-4 w-[2px] rounded-full bg-[var(--border)]"
        />
        {/* Animated emerald spine draw */}
        <motion.span
          aria-hidden="true"
          initial={reduceMotion ? { scaleY: 1 } : { scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={
            reduceMotion
              ? { duration: 0 }
              : { duration: 0.55, delay: 0.08, ease: EASE_SMOOTH }
          }
          className="absolute left-[14px] top-4 bottom-4 w-[2px] origin-top rounded-full bg-[var(--brand)]"
        />

        {items.map((item, idx) => {
          const isOpen = openIdx === idx;
          const isAlert = item.status === "warning" || item.status === "fallback";
          const isError = item.status === "error";

          const nodeTone = isError
            ? "border-[var(--accent)] bg-[var(--hazard-bg)] text-[var(--hazard-fg)]"
            : isAlert
              ? "border-[var(--urgent-fg)] bg-[var(--urgent-bg)] text-[var(--urgent-fg)]"
              : "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]";

          const pillTone = isError
            ? "bg-[var(--hazard-bg)] text-[var(--hazard-fg)] border-[var(--hazard-border)]"
            : isAlert
              ? "bg-[var(--urgent-bg)] text-[var(--urgent-fg)] border-[var(--urgent-border)]"
              : "bg-[var(--city-bg)] text-[var(--city-fg)] border-[var(--city-border)]";

          return (
            <motion.li
              key={`${item.index}-${idx}`}
              initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 12, x: -8 }}
              animate={{ opacity: 1, y: 0, x: 0 }}
              transition={
                reduceMotion
                  ? { duration: 0 }
                  : { duration: 0.3, delay: 0.08 + idx * 0.09, ease: EASE_SMOOTH }
              }
              className="relative"
            >
              {/* Tactile spring-pop step circle with animated check */}
              <motion.span
                aria-hidden="true"
                initial={reduceMotion ? { scale: 1 } : { scale: 0.6 }}
                animate={{ scale: 1 }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : {
                        type: "spring",
                        stiffness: 380,
                        damping: 24,
                        delay: 0.1 + idx * 0.09,
                      }
                }
                className={`absolute -left-10 top-2 flex h-7 w-7 items-center justify-center rounded-full border-2 text-[11px] font-bold shadow-sm ${nodeTone}`}
              >
                {item.status === "ok" || item.status === "ready" ? (
                  <AnimatedCheckIcon delay={0.18 + idx * 0.12} />
                ) : (
                  <span className="leading-none">!</span>
                )}
              </motion.span>

              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIdx((cur) => (cur === idx ? null : idx))}
                className={`w-full rounded-xl border px-4 py-3 text-left transition-[transform,border-color,background-color] duration-150 hover:translate-x-[3px] ${
                  isOpen
                    ? "border-[var(--brand)] bg-[var(--surface)]"
                    : "border-[var(--border)] bg-[var(--subtle)] hover:border-[var(--border-strong)]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--ink)]">
                    {item.title}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${pillTone}`}
                  >
                    {statusLabel(item.status)}
                  </span>
                </div>
                <p className="mt-1 text-xs sm:text-[13px] leading-relaxed text-[var(--muted)]">
                  {item.summary}
                </p>

                <AnimatePresence initial={false}>
                  {isOpen && item.extra && (
                    <motion.div
                      initial={reduceMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: reduceMotion ? 0.1 : 0.22, ease: EASE_SMOOTH }}
                      className="overflow-hidden"
                    >
                      <p className="mt-2.5 border-t border-[var(--border)] pt-2 text-xs leading-relaxed text-[var(--ink)]">
                        {item.extra}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </button>
            </motion.li>
          );
        })}
      </ol>
    </div>
  );
}

function cleanOfficeFromSummary(summary: string): string | null {
  const match =
    summary.match(/primary:\s*([^,;)]+)/i) ||
    summary.match(/routed to\s+([^,;)]+)/i) ||
    summary.match(/ready for\s+([^,;)]+)/i);
  return match?.[1]?.trim() || null;
}

function describeUrgency(summary: string): string {
  const lower = summary.toLowerCase();
  if (lower.includes("safety_hazard") || lower.includes("safety hazard")) {
    return "This looks unsafe and needs quick attention.";
  }
  if (lower.includes("urgent")) {
    return "This needs to be fixed soon.";
  }
  if (lower.includes("cosmetic")) {
    return "This mostly affects how the area looks, not safety.";
  }
  return "This looks like a normal fix-it job.";
}

/**
 * Translates any stored or live trace (including older technical traces in Supabase)
 * into 3 to 4 warm, plain-English steps anyone can understand.
 */
export function traceToTimelineItems(trace: AgentTraceStep[]): TimelineItem[] {
  if (!trace || trace.length === 0) return [];

  const stage0 = trace.find((s) => /stage 0|postgis|spatial|census|boundary/i.test(`${s.stage} ${s.agent}`));
  const stage1 = trace.find((s) => /stage 1|vision/i.test(`${s.stage} ${s.agent}`));
  const neighborsStep = trace.find((s) => /stage 3|dedupe|duplicate/i.test(`${s.stage} ${s.agent}`));
  const rulesStep = trace.find((s) => /stage 2a|rag|policy doc|ordinance/i.test(`${s.stage} ${s.agent}`));
  const routerStep = trace.find((s) => /stage 2b|router|policy agent/i.test(`${s.stage} ${s.agent}`));

  const items: TimelineItem[] = [];

  if (stage0) {
    const office = cleanOfficeFromSummary(stage0.summary);
    const ambiguous = stage0.status === "warning" || /ambigu|border|edge/i.test(stage0.summary);
    items.push({
      index: "1",
      title: "Found the spot on the map",
      summary: ambiguous
        ? "This spot sits right next to a line on the map, so a helper will double-check who takes care of it."
        : office
          ? `We checked your map pin and saw that ${office} takes care of this spot.`
          : "We checked your map pin to see which local area it sits inside.",
      extra:
        "Every street, highway, and neighborhood belongs to a different group. Checking the map pin first stops reports from getting sent to the wrong place.",
      status: stage0.status === "ok" ? "ok" : "warning",
    });
  }

  if (stage1) {
    items.push({
      index: String(items.length + 1),
      title: "Looked at your photo",
      summary: `We looked at your picture to see what is broken. ${describeUrgency(stage1.summary)}`,
      extra:
        "You can always change the title, message, or how urgent it is before you send it.",
      status: stage1.status === "error" ? "error" : stage1.status === "warning" ? "warning" : "ok",
    });
  }

  if (neighborsStep || rulesStep) {
    const dupFound =
      neighborsStep &&
      /found\s+[1-9]/i.test(neighborsStep.summary) &&
      !/found\s+0/i.test(neighborsStep.summary);
    items.push({
      index: String(items.length + 1),
      title: "Checked neighbors & local rules",
      summary: dupFound
        ? "A neighbor nearby already reported something similar, so you can team up instead of making two reports."
        : "We checked if any neighbors already reported this spot and matched the local rule that covers it.",
      extra: dupFound
        ? "Adding your voice to a neighbor's report helps it reach the right team faster."
        : "Matching the right rule helps explain clearly why this team should fix the problem.",
      status: dupFound ? "warning" : "ok",
    });
  }

  if (routerStep) {
    const office = cleanOfficeFromSummary(routerStep.summary) || cleanOfficeFromSummary(stage0?.summary || "");
    const needsCheck = routerStep.status === "warning" || /review|verify|low/i.test(routerStep.summary);
    items.push({
      index: String(items.length + 1),
      title: "Picked the right team to help",
      summary: needsCheck
        ? "A local reviewer will double-check which team owns this spot before the note gets sent."
        : office
          ? `Your note is ready for ${office} so the right crew knows where to go.`
          : "Your note is ready for the right local team so they know where to go.",
      extra:
        "Once enough neighbors confirm a report, CivicRoute shares it with that team automatically.",
      status: needsCheck ? "warning" : "ok",
    });
  }

  // Fallback for any unexpected legacy trace shape
  if (items.length === 0) {
    return trace.map((step, i) => ({
      index: String(i + 1),
      title: `Step ${i + 1}`,
      summary:
        step.status === "warning"
          ? "We spotted something that needs a quick human look."
          : "We finished checking this part of your report.",
      extra: "Everything here helps make sure your report reaches the right local team.",
      status: step.status,
    }));
  }

  return items;
}
