"use client";

import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { EASE_SMOOTH, SPRING_LAYOUT } from "@/lib/ease";
import {
  CivicRouteMark,
  IconCheck,
  IconInstall,
  IconPin,
  IconRoute,
} from "./icons";

type Platform = "ios" | "android" | "desktop";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const GUIDE_CONTENT: Record<
  Platform,
  {
    tab: string;
    label: string;
    browserHint: string;
    steps: Array<{ title: string; detail: string; phoneCaption: string }>;
  }
> = {
  ios: {
    tab: "iOS / iPadOS",
    label: "Safari on iPhone or iPad",
    browserHint: "Apple requires Safari for Home Screen standalone install.",
    steps: [
      {
        title: "Open CivicRoute in Safari and tap Share",
        detail:
          "Tap the square-with-arrow Share icon in Safari's bottom toolbar (top toolbar on iPad).",
        phoneCaption: "Safari toolbar > Share button",
      },
      {
        title: "Scroll and pick Add to Home Screen",
        detail:
          "Scroll down the share sheet until you see Add to Home Screen with the plus square icon.",
        phoneCaption: "Share sheet > Add to Home Screen",
      },
      {
        title: "Confirm Add to launch standalone",
        detail:
          "Tap Add in the top-right corner. CivicRoute launches full-screen from your Home Screen and enables the quick Google Maps shortcut in the bottom dock.",
        phoneCaption: "Home Screen > CivicRoute standalone",
      },
    ],
  },
  android: {
    tab: "Android",
    label: "Chrome on Android",
    browserHint: "Use the one-tap install button below if shown, or Chrome's menu.",
    steps: [
      {
        title: "Open Chrome menu or tap Install below",
        detail:
          "If Chrome offers the native install prompt, tap Install CivicRoute App right on this page. Otherwise tap the three-dot menu.",
        phoneCaption: "Chrome menu (three dots) or prompt",
      },
      {
        title: "Select Add to Home screen / Install app",
        detail:
          "Confirm the prompt so Android packages CivicRoute with its street-sign shield icon and standalone launch bar.",
        phoneCaption: "Menu > Install app",
      },
      {
        title: "Open from your app drawer",
        detail:
          "Launch CivicRoute directly from your Home Screen or drawer. The bottom dock automatically swaps Install for one-tap Google Maps directions.",
        phoneCaption: "App drawer > CivicRoute",
      },
    ],
  },
  desktop: {
    tab: "Desktop",
    label: "Chrome / Edge on macOS or Windows",
    browserHint: "Keep CivicRoute pinned as a standalone dispatch window.",
    steps: [
      {
        title: "Click the install icon in the address bar",
        detail:
          "Look for the monitor-with-down-arrow icon on the right side of Chrome or Edge's URL bar, or click Install CivicRoute App below.",
        phoneCaption: "Address bar > Install icon",
      },
      {
        title: "Confirm the desktop app window",
        detail:
          "Click Install. CivicRoute opens in its own compact window with no browser tab clutter.",
        phoneCaption: "Dialog > Install CivicRoute",
      },
      {
        title: "Pin to your dock or taskbar",
        detail:
          "Keep it one click away for field verification, community map monitoring, and Verification Queue reviews.",
        phoneCaption: "Dock / Taskbar > CivicRoute",
      },
    ],
  },
};

const PLATFORMS: Platform[] = ["ios", "android", "desktop"];

function detectClientPlatform(): Platform {
  if (typeof window === "undefined") return "ios";
  const ua = window.navigator.userAgent || "";
  const platform = window.navigator.platform || "";
  const maxTouchPoints = window.navigator.maxTouchPoints || 0;

  // Detect iPhone, iPod, iPad, and iPadOS reporting desktop MacIntel UA
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === "MacIntel" && maxTouchPoints > 1);
  if (isIOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export function InstallGuide() {
  const [detected, setDetected] = useState<Platform>("ios");
  const [activePlatform, setActivePlatform] = useState<Platform>("ios");
  const [isStandalone, setIsStandalone] = useState(false);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [installOutcome, setInstallOutcome] = useState<string | null>(null);

  // IntersectionObserver-driven phone walkthrough autoplay / pause
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [paused, setPaused] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const plat = detectClientPlatform();
    setDetected(plat);
    setActivePlatform(plat);

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () =>
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  useEffect(() => {
    const el = frameRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.3 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (!inView || paused || reduced) return;
    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % 3);
    }, 3200);
    return () => window.clearInterval(timer);
  }, [inView, paused, activePlatform]);

  const handleInstallClick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    setInstallOutcome(
      res.outcome === "accepted"
        ? "CivicRoute installed. Launch it from your Home Screen or app launcher."
        : "Install prompt dismissed. You can install anytime using the steps below."
    );
    setInstallPrompt(null);
  };

  const handleTabKey = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const nextIdx =
        e.key === "ArrowRight"
          ? (idx + 1) % PLATFORMS.length
          : (idx - 1 + PLATFORMS.length) % PLATFORMS.length;
      setActivePlatform(PLATFORMS[nextIdx]);
      setActiveStep(0);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const guide = GUIDE_CONTENT[activePlatform];

  return (
    <>
      <section className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
            Add CivicRoute to your phone
          </h1>
          <p className="max-w-2xl text-sm text-[var(--muted)]">
            Launch full-screen with faster camera reporting and a quick Google Maps shortcut
            in the bottom bar once installed.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--city-border)] bg-[var(--city-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--city-fg)]">
            <IconCheck className="w-3.5 h-3.5" />
            <span>
              Detected: {GUIDE_CONTENT[detected].tab}
              {isStandalone ? " (installed)" : ""}
            </span>
          </span>
        </div>
      </section>

      {isStandalone && (
        <div
          role="status"
          className="rounded-xl border border-[var(--city-border)] bg-[var(--city-bg)] p-4 text-sm text-[var(--city-fg)] flex items-center gap-2.5"
        >
          <IconCheck className="w-4 h-4 shrink-0" />
          <span>
            CivicRoute is already running in standalone app mode. The bottom mobile dock now displays your quick Google Maps Directions shortcut.
          </span>
        </div>
      )}

      {installPrompt && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--brand)] bg-[var(--surface)] p-4">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-[var(--ink)]">
              One-tap browser install available
            </div>
            <p className="text-xs text-[var(--muted)]">
              Your browser supports direct installation of CivicRoute.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleInstallClick()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--brand)] px-5 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
          >
            <IconInstall className="w-4 h-4" />
            <span>Install CivicRoute app</span>
          </button>
        </div>
      )}

      {installOutcome && (
        <div
          role="status"
          className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--ink)]"
        >
          {installOutcome}
        </div>
      )}

      {/* Platform Switcher Tabs */}
      <div
        role="tablist"
        data-no-reveal=""
        aria-label="Choose device platform"
        className="inline-flex w-full sm:w-auto items-center rounded-md border border-[var(--border)] bg-[var(--subtle)] p-1 gap-1"
      >
        {PLATFORMS.map((plat, idx) => {
          const selected = activePlatform === plat;
          return (
            <button
              key={plat}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              tabIndex={selected ? 0 : -1}
              aria-selected={selected}
              onClick={() => {
                setActivePlatform(plat);
                setActiveStep(0);
              }}
              onKeyDown={(e) => handleTabKey(e, idx)}
              className={`relative inline-flex flex-1 sm:flex-none items-center justify-center min-h-[40px] rounded-[5px] px-4 leading-none text-sm font-semibold transition-colors ${
                selected
                  ? "text-[var(--brand-fg)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {selected && (
                <motion.span
                  layoutId="install-platform-pill"
                  transition={reduceMotion ? { duration: 0 } : SPRING_LAYOUT}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-[5px] bg-[var(--brand)]"
                />
              )}
              <span className="relative z-10">{GUIDE_CONTENT[plat].tab}</span>
            </button>
          );
        })}
      </div>

      {/* Interactive Walkthrough Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Phone-Frame Autoplay Walkthrough (IntersectionObserver controlled) */}
        <div
          ref={frameRef}
          className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="cr-index text-[var(--muted)]">
              Interactive Walkthrough
            </span>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-pressed={paused}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--subtle)] px-3 text-[11px] font-mono font-semibold text-[var(--ink)] hover:bg-[var(--city-bg)]"
            >
              <span>{paused ? "Play walkthrough" : "Pause walkthrough"}</span>
            </button>
          </div>

          <div className="mx-auto w-full max-w-[270px] rounded-[28px] border-2 border-[var(--border-strong)] bg-[var(--bg)] p-3 shadow-[0_12px_28px_rgba(23,32,38,0.12)]">
            <div className="mx-auto mb-3 h-4 w-20 rounded-full bg-[var(--ink)]/90" aria-hidden="true" />
            <div className="flex flex-col items-center justify-between gap-4 overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface)] px-4 py-6 min-h-[290px] text-center">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`${activePlatform}-${activeStep}`}
                  initial={reduceMotion ? { opacity: 0 } : { x: 24, opacity: 0 }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={reduceMotion ? { opacity: 0 } : { x: -20, opacity: 0 }}
                  transition={{ duration: reduceMotion ? 0.12 : 0.28, ease: EASE_SMOOTH }}
                  className="flex flex-col items-center gap-4"
                >
                  <div className="flex flex-col items-center gap-2">
                    <CivicRouteMark className="w-12 h-12" />
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--brand)]">
                      Step {activeStep + 1} of 3
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <h2 className="text-sm font-bold text-[var(--ink)]">
                      {guide.steps[activeStep].title}
                    </h2>
                    <p className="font-mono text-[11px] text-[var(--muted)]">
                      {guide.steps[activeStep].phoneCaption}
                    </p>
                  </div>
                </motion.div>
              </AnimatePresence>

              <div className="w-full space-y-2">
                <div
                  aria-hidden="true"
                  className="mx-auto h-1 w-full max-w-[160px] overflow-hidden rounded-full bg-[var(--subtle)]"
                >
                  <div
                    key={`fill-${activePlatform}-${activeStep}`}
                    className="cr-step-fill h-full w-full rounded-full bg-[var(--brand)]"
                    style={{
                      animationPlayState: paused || !inView ? "paused" : "running",
                    }}
                  />
                </div>
                <div className="flex w-full items-center justify-center gap-1.5">
                  {[0, 1, 2].map((stepIdx) => (
                    <button
                      key={stepIdx}
                      type="button"
                      aria-label={`Preview step ${stepIdx + 1}`}
                      onClick={() => {
                        setActiveStep(stepIdx);
                        setPaused(true);
                      }}
                      className={`h-2 rounded-full transition-all duration-300 ${
                        activeStep === stepIdx
                          ? "w-7 bg-[var(--brand)]"
                          : "w-2 bg-[var(--border-strong)]"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="mx-auto mt-3 h-1 w-24 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />
          </div>
        </div>

        {/* Right: Step-by-Step Instructions */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="cr-h2 font-bold text-[var(--ink)]">
                {guide.label}
              </h2>
              <p className="text-xs text-[var(--muted)]">{guide.browserHint}</p>
            </div>

            <ol className="space-y-3">
              {guide.steps.map((step, idx) => {
                const current = activeStep === idx;
                return (
                  <li key={step.title}>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveStep(idx);
                        setPaused(true);
                      }}
                      className={`w-full rounded-lg border p-4 text-left transition-[transform,border-color,background-color] duration-200 ${
                        current
                          ? "cr-install-active-bar translate-x-1 border-[var(--brand)] bg-[var(--city-bg)] text-[var(--city-fg)]"
                          : "border-[var(--border)] bg-[var(--subtle)] text-[var(--ink)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold cr-tabular ${
                            current
                              ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)]"
                              : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="space-y-1">
                          <div className="text-sm font-bold">{step.title}</div>
                          <p
                            className={`text-xs leading-relaxed ${
                              current ? "text-[var(--city-fg)]" : "text-[var(--muted)]"
                            }`}
                          >
                            {step.detail}
                          </p>
                        </div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>

            <div className="flex flex-wrap gap-2.5 pt-2 border-t border-[var(--border)]">
              <Link
                href="/report"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
              >
                <IconRoute className="w-4 h-4" />
                <span>Back to report form</span>
              </Link>
              <Link
                href="/map"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
              >
                <IconPin className="w-4 h-4" />
                <span>Open neighborhood map</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
