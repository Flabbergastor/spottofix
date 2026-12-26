"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { EASE_SMOOTH } from "@/lib/ease";
import { ExpandingArrowCta } from "./motion/expanding-arrow-cta";
import { Magnetic } from "./motion/magnetic";

export function PerspectiveMultiplaneHero() {
  const heroRef = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const glareRef = useRef<HTMLDivElement | null>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [canTilt, setCanTilt] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    ).matches;
    setCanTilt(finePointer && !reduced);
    if (reduced) return;

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const el = heroRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = Math.max(1, rect.height + 120);
      const raw = (-rect.top + 40) / total;
      setScrollProgress(Math.max(0, Math.min(1, raw)));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const ringScale = 1 + scrollProgress * 0.14;
  const innerRingScale = 1 + scrollProgress * 0.08;
  const cardShiftY = -scrollProgress * 22;

  const handleCardPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!canTilt || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    const rotY = (px - 0.5) * 6; // capped to +-3deg
    const rotX = (0.5 - py) * 6;
    const shiftX = (px - 0.5) * 8; // +-4px inner photo shift
    const shiftY = (py - 0.5) * 8;
    cardRef.current.style.transition = "transform 180ms ease-out";
    cardRef.current.style.transform = `perspective(900px) translate3d(0, ${cardShiftY.toFixed(1)}px, 0) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
    if (imgRef.current) {
      imgRef.current.style.transition = "transform 180ms ease-out";
      imgRef.current.style.transform = `scale(1.04) translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px, 0)`;
    }
    if (glareRef.current) {
      glareRef.current.style.opacity = "1";
      glareRef.current.style.background = `radial-gradient(260px circle at ${(px * 100).toFixed(1)}% ${(py * 100).toFixed(1)}%, rgba(255,255,255,0.2), transparent 65%)`;
    }
  };

  const handleCardPointerLeave = () => {
    if (!cardRef.current) return;
    cardRef.current.style.transition = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
    cardRef.current.style.transform = `perspective(900px) translate3d(0, ${cardShiftY.toFixed(1)}px, 0) rotateX(0deg) rotateY(0deg)`;
    if (imgRef.current) {
      imgRef.current.style.transition = "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)";
      imgRef.current.style.transform = "scale(1) translate3d(0, 0, 0)";
    }
    if (glareRef.current) {
      glareRef.current.style.opacity = "0";
    }
  };

  return (
    <section
      ref={heroRef}
      aria-labelledby="hero-title"
      className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 lg:p-10"
    >
      {/* Counter-rotating orbital survey rings behind the hero (masked left edge so text stays clear) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
        style={{
          maskImage: "linear-gradient(to right, transparent 0%, transparent 18%, black 42%)",
          WebkitMaskImage:
            "linear-gradient(to right, transparent 0%, transparent 18%, black 42%)",
        }}
      >
        <div
          className="cr-orbit-cw absolute left-1/2 top-1/2 lg:left-[74%] h-[588px] w-[588px] rounded-full border border-dashed border-[var(--ring-dash)] opacity-75"
          style={
            {
              ["--ring-scale" as string]: ringScale.toFixed(3),
              ["--ring-rot" as string]: `${(scrollProgress * 22).toFixed(1)}deg`,
            } as CSSProperties
          }
        />
        <div
          className="cr-orbit-ccw absolute left-1/2 top-1/2 lg:left-[74%] h-[400px] w-[400px] rounded-full border border-[var(--ring-stroke)] opacity-80"
          style={
            {
              ["--ring-scale" as string]: innerRingScale.toFixed(3),
              ["--ring-rot" as string]: `${(-scrollProgress * 18).toFixed(1)}deg`,
            } as CSSProperties
          }
        />
      </div>

      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left: Plain, single-tone civic headline and actions */}
        <div className="lg:col-span-7 space-y-5">
          {/* #9 Staggered masked line rise (no blur, 360ms, 60ms stagger) */}
          <h1
            id="hero-title"
            className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight leading-[1.12] text-[var(--ink)]"
          >
            {["Report a local issue", "to the right office"].map((line, i) => (
              <span key={line} className="block overflow-hidden">
                <motion.span
                  className="block"
                  initial={reduceMotion ? { opacity: 0 } : { y: "100%", opacity: 1 }}
                  animate={{ y: "0%", opacity: 1 }}
                  transition={
                    reduceMotion
                      ? { duration: 0.12 }
                      : { duration: 0.36, delay: i * 0.06, ease: EASE_SMOOTH }
                  }
                >
                  {line}
                </motion.span>
              </span>
            ))}
          </h1>

          <p
            className="cr-hero-line max-w-xl text-base text-[var(--muted)] leading-relaxed"
            style={{ ["--hero-delay" as string]: "160ms" } as CSSProperties}
          >
            Not sure whether a pothole, broken neighborhood gate, or highway guardrail
            belongs to your city, county, state DOT, utility, or HOA? Share a photo and
            location pin anywhere in the US, and CivicRoute prepares the report for the
            office that maintains that spot.
          </p>

          <div
            className="cr-hero-line flex flex-col sm:flex-row sm:items-center gap-3 pt-1"
            style={{ ["--hero-delay" as string]: "270ms" } as CSSProperties}
          >
            <ExpandingArrowCta href="/report" variant="accent">
              Report an issue
            </ExpandingArrowCta>
            <Magnetic strength={0.22}>
              <Link
                href="/map"
                className="cr-btn cr-lift cr-btn-shimmer inline-flex min-h-[48px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-6 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors"
              >
                View neighborhood map
              </Link>
            </Magnetic>
          </div>

          {/* #10 Trust footnote slide */}
          <p
            className="cr-hero-line text-xs text-[var(--muted)]"
            style={{ ["--hero-delay" as string]: "180ms" } as CSSProperties}
          >
            Works across all 50 US states. No account required.
          </p>
        </div>

        {/* Right: Single real field example card with scroll parallax & 3D pointer tilt */}
        <figure
          ref={cardRef}
          onPointerMove={handleCardPointerMove}
          onPointerLeave={handleCardPointerLeave}
          className="cr-hero-line group relative lg:col-span-5 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg)] shadow-[0_14px_34px_rgba(23,32,38,0.12)]"
          style={
            {
              ["--hero-delay" as string]: "220ms",
              transform: `perspective(960px) translate3d(0, ${cardShiftY.toFixed(1)}px, 0)`,
              transformStyle: "preserve-3d",
            } as CSSProperties
          }
        >
          <div
            ref={glareRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-20 opacity-0 transition-opacity duration-200"
          />
          <div className="aspect-[16/10] w-full overflow-hidden border-b border-[var(--border)] bg-[var(--subtle)]">
            <img
              ref={imgRef}
              src="/samples/pothole-cumming.jpg"
              alt="Deep asphalt pothole along the brick curb on Dahlonega Street in Cumming"
              width={640}
              height={400}
              fetchPriority="high"
              className="h-full w-full object-cover"
            />
          </div>
          <figcaption className="relative z-10 p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[var(--ink)]">Example routing result</span>
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex items-start justify-between gap-3">
                <dt className="text-[var(--muted)] shrink-0">Location</dt>
                <dd className="text-right font-medium text-[var(--ink)]">
                  215 Dahlonega St, Cumming
                </dd>
              </div>
              {/* #16 Subtle initial wash fading after 400ms delay */}
              <div className="cr-row-wash -mx-1.5 flex items-start justify-between gap-3 px-1.5 py-0.5">
                <dt className="text-[var(--muted)] shrink-0">Assigned to</dt>
                <dd className="text-right font-semibold text-[var(--brand)]">
                  City of Cumming Public Works
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-[var(--muted)] shrink-0">Priority</dt>
                <dd className="inline-flex items-center rounded-full border border-[var(--hazard-border)] bg-[var(--hazard-bg)] px-2.5 py-0.5 text-right font-semibold text-[var(--hazard-fg)]">
                  Safety hazard
                </dd>
              </div>
            </dl>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
