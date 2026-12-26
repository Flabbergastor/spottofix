"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  buildGoogleMapsDirectionsUrl,
  loadFieldDraft,
} from "@/lib/field-storage";
import { AnimatedThemeToggle } from "./animated-theme-toggle";
import { BackToTop } from "./back-to-top";
import {
  CivicRouteMark,
  IconAdmin,
  IconClose,
  IconDirections,
  IconInbox,
  IconInstall,
  IconMap,
  IconReport,
} from "./icons";
import { ScrollRevealObserver } from "./scroll-reveal-observer";
import { TopographicWallpaper } from "./topographic-wallpaper";

const DESKTOP_NAV = [
  { href: "/", label: "Home", Icon: null },
  { href: "/report", label: "Report", Icon: IconReport },
  { href: "/map", label: "Map", Icon: IconMap },
  { href: "/activity", label: "Activity", Icon: IconInbox },
  { href: "/admin", label: "Admin", Icon: IconAdmin },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [quickDirectionsUrl, setQuickDirectionsUrl] = useState(
    buildGoogleMapsDirectionsUrl(34.2073, -84.1402)
  );
  const menuBtnRef = useRef<HTMLButtonElement | null>(null);
  const progressRailRef = useRef<HTMLDivElement | null>(null);
  const navLinkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [routeSweepKey, setRouteSweepKey] = useState(0);
  const firstRouteRef = useRef(true);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [pill, setPill] = useState<{
    left: number;
    width: number;
    visible: boolean;
    animate: boolean;
  }>({ left: 0, width: 0, visible: false, animate: false });
  const hasMeasuredPillRef = useRef(false);

  const measurePill = useCallback(() => {
    const activeEl = navLinkRefs.current[pathname];
    if (!activeEl) {
      setPill((prev) => ({ ...prev, visible: false }));
      return;
    }
    const nextLeft = activeEl.offsetLeft;
    const nextWidth = activeEl.offsetWidth;
    setPill({
      left: nextLeft,
      width: nextWidth,
      visible: true,
      animate: hasMeasuredPillRef.current,
    });
    hasMeasuredPillRef.current = true;
  }, [pathname]);

  useEffect(() => {
    setReduceMotion(
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }, []);

  useEffect(() => {
    const raf = window.requestAnimationFrame(measurePill);
    window.addEventListener("resize", measurePill);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", measurePill);
    };
  }, [measurePill, isStandalone]);

  useEffect(() => {
    setMenuOpen(false);
    if (firstRouteRef.current) {
      firstRouteRef.current = false;
    } else {
      setRouteSweepKey((k) => k + 1);
    }
    if (progressRailRef.current) {
      progressRailRef.current.style.transform = "scaleX(0)";
    }

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const draft = loadFieldDraft();
    if (
      draft &&
      typeof draft.lat === "number" &&
      typeof draft.lng === "number"
    ) {
      setQuickDirectionsUrl(buildGoogleMapsDirectionsUrl(draft.lat, draft.lng));
    }
  }, [pathname]);

  useEffect(() => {
    let rafId = 0;
    const updateScroll = () => {
      rafId = 0;
      const y = window.scrollY;
      setScrolled(y > 40);
      const rail = progressRailRef.current;
      if (rail) {
        const docHeight =
          document.documentElement.scrollHeight - window.innerHeight;
        const pct = docHeight > 0 ? Math.max(0, Math.min(1, y / docHeight)) : 0;
        rail.style.transform = `scaleX(${pct.toFixed(4)})`;
      }
    };
    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateScroll);
      }
    };
    updateScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth >= 1100) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const headerVars = {
    "--header-h": "70px",
  } as CSSProperties;

  return (
    <div
      style={headerVars}
      className="min-h-dvh flex flex-col bg-[var(--bg)] text-[var(--ink)] relative"
    >
      <TopographicWallpaper />
      <div className="cr-grain-layer" aria-hidden="true" />
      {routeSweepKey > 0 && (
        <div key={`route-${routeSweepKey}`} aria-hidden="true" className="cr-route-bar" />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px] bg-transparent"
      >
        <div
          ref={progressRailRef}
          className="h-full w-full origin-left bg-gradient-to-r from-[var(--brand)] via-[var(--brand)] to-[var(--accent)]"
          style={{ transform: "scaleX(0)" }}
        />
      </div>
      <ScrollRevealObserver />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-[var(--brand)] focus:px-5 focus:py-2.5 focus:text-[var(--brand-fg)] focus:font-semibold"
      >
        Skip to main content
      </a>

      {/* Locked-dimension Floating Liquid-Glass Top Navbar (paint-only transitions on scroll) */}
      <header className="sticky top-0 z-40 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] sm:px-6">
        <div
          className={`cr-liquid-glass mx-auto flex h-[56px] max-w-6xl items-center justify-between gap-3 rounded-full pl-2.5 pr-2 transition-[box-shadow,border-color,background-color] duration-200 ease-out ${
            scrolled ? "cr-liquid-glass-scrolled" : ""
          }`}
        >
          <Link
            href="/"
            className="group/brand flex items-center gap-2.5 min-h-[44px] pr-2 rounded-full shrink-0 focus-visible:outline-offset-2"
            aria-label="CivicRoute home"
          >
            <CivicRouteMark className="cr-logo-tilt h-9 w-9 shrink-0" />
            <div className="min-w-0 leading-tight">
              <span className="block text-[15px] font-bold tracking-tight text-[var(--ink)]">
                CivicRoute
              </span>
              <span className="hidden min-[1100px]:block text-[10px] font-medium text-[var(--muted)]">
                US Civic Routing
              </span>
            </div>
          </Link>

          {/* Inline desktop navigation (>= 1100px) with deterministic offsetLeft sliding pill */}
          <nav
            aria-label="Primary navigation"
            className="relative hidden min-[1100px]:flex items-center gap-1"
          >
            <span
              aria-hidden="true"
              style={{
                transform: `translate3d(${pill.left}px, 0, 0)`,
                width: `${pill.width}px`,
                opacity: pill.visible ? 1 : 0,
              }}
              className={`pointer-events-none absolute left-0 top-0 bottom-0 z-0 rounded-full bg-[var(--brand)] ${
                pill.animate && !reduceMotion
                  ? "transition-[transform,width,opacity] duration-[180ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]"
                  : ""
              }`}
            />
            {DESKTOP_NAV.map(({ href, label, Icon }) => {
              const active = pathname === href;
              return (
                <Link
                  key={href}
                  href={href}
                  ref={(el) => {
                    navLinkRefs.current[href] = el;
                  }}
                  aria-current={active ? "page" : undefined}
                  className={`cr-nav-link relative z-10 inline-flex h-[38px] items-center gap-1.5 rounded-full px-3.5 text-sm font-medium whitespace-nowrap ${
                    active ? "text-[var(--brand-fg)]" : "text-[var(--ink)]"
                  }`}
                >
                  {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
                  <span>{label}</span>
                </Link>
              );
            })}
            {!isStandalone && (
              <Link
                href="/install"
                ref={(el) => {
                  navLinkRefs.current["/install"] = el;
                }}
                aria-current={pathname === "/install" ? "page" : undefined}
                className={`cr-nav-link relative z-10 inline-flex h-[38px] items-center gap-1.5 rounded-full px-3 text-sm font-medium whitespace-nowrap ${
                  pathname === "/install"
                    ? "text-[var(--brand-fg)]"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                <IconInstall className="w-3.5 h-3.5 shrink-0" />
                <span>Install app</span>
              </Link>
            )}
          </nav>

          {/* Theme toggle + mobile menu toggle (<= 1099px) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <AnimatedThemeToggle />
            <button
              ref={menuBtnRef}
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
              className="min-[1100px]:hidden inline-flex h-[44px] w-[44px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--subtle)] active:scale-95 transition-all duration-200"
            >
              {menuOpen ? (
                <IconClose className="w-5 h-5" />
              ) : (
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="square"
                  aria-hidden="true"
                >
                  <path d="M4 7h16" />
                  <path d="M4 12h16" />
                  <path d="M4 17h16" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Floating glass mobile/tablet drawer (<= 1099px) */}
      {menuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMenuOpen(false)}
            className="min-[1100px]:hidden cr-backdrop-fade fixed inset-0 z-30 bg-black/25 backdrop-blur-[2px]"
          />
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            style={{ top: "calc(var(--header-h) + 12px + env(safe-area-inset-top))" }}
            className="min-[1100px]:hidden cr-liquid-glass cr-drawer-in fixed left-3 right-3 z-40 rounded-2xl p-3 space-y-2 max-h-[calc(100dvh-var(--header-h)-32px)] overflow-y-auto"
          >
            <div className="flex flex-col gap-1">
              {DESKTOP_NAV.filter((item) => item.href !== "/report").map(({ href, label, Icon }) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMenuOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                      active
                        ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                        : "text-[var(--ink)] hover:bg-[var(--subtle)]"
                    }`}
                  >
                    {Icon && <Icon className="w-4 h-4 shrink-0" />}
                    <span>{label}</span>
                  </Link>
                );
              })}

              {isStandalone ? (
                <a
                  href={quickDirectionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setMenuOpen(false)}
                  className="flex min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors"
                >
                  <IconDirections className="w-4 h-4 shrink-0" />
                  <span>Google Maps directions</span>
                </a>
              ) : (
                <Link
                  href="/install"
                  onClick={() => setMenuOpen(false)}
                  aria-current={pathname === "/install" ? "page" : undefined}
                  className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-3.5 text-sm font-semibold transition-colors ${
                    pathname === "/install"
                      ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                      : "text-[var(--ink)] hover:bg-[var(--subtle)]"
                  }`}
                >
                  <IconInstall className="w-4 h-4 shrink-0" />
                  <span>Install app</span>
                </Link>
              )}
            </div>

            <div className="border-t border-[var(--border)] pt-2">
              <Link
                href="/report"
                onClick={() => setMenuOpen(false)}
                className="cr-btn flex w-full min-h-[46px] items-center justify-center rounded-lg bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-fg)] hover:bg-[var(--accent-hover)] transition-colors"
              >
                Report an issue
              </Link>
            </div>
          </nav>
        </>
      )}

      <main
        id="main-content"
        className="relative z-10 flex-1 mx-auto w-full max-w-6xl space-y-10 sm:space-y-12 px-3 pt-6 pb-[calc(3rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 sm:pb-16 min-w-0"
      >
        {children}
      </main>

      {/* Responsive 3-part civic footer across all viewports */}
      <footer className="relative z-10 border-t border-[var(--border)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)]">
        <div className="cr-footer-grid mx-auto max-w-6xl px-4 sm:px-6 py-8 sm:py-10 text-sm">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <CivicRouteMark className="w-7 h-7 shrink-0" />
              <span className="text-[15px] font-bold tracking-tight text-[var(--ink)]">
                CivicRoute
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[var(--muted)] max-w-sm">
              CivicRoute is an independent reporting helper for US communities.
              For emergencies such as downed power lines or active hazards, call 911.
            </p>
            <Link
              href="/arcade"
              title="Open the hidden Road Crew mini-game"
              className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--muted)] hover:border-[var(--brand)] hover:bg-[var(--city-bg)] hover:text-[var(--city-fg)] focus-visible:border-[var(--brand)] focus-visible:text-[var(--city-fg)] transition-colors"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="2" y="7" width="20" height="10" rx="4" />
                <path d="M6 12h4" />
                <path d="M8 10v4" />
                <circle cx="15.5" cy="11" r="1" fill="currentColor" stroke="none" />
                <circle cx="17.5" cy="13" r="1" fill="currentColor" stroke="none" />
              </svg>
              <span>Play Road Crew Mini-Game</span>
            </Link>
          </div>

          <div className="cr-footer-cols">
            <div className="space-y-2">
              <h2 className="text-xs font-semibold text-[var(--ink)]">App pages</h2>
              <ul className="space-y-0.5 text-xs text-[var(--muted)]">
                <li>
                  <Link href="/report" className="cr-footer-link hover:text-[var(--ink)]">
                    Report an issue
                  </Link>
                </li>
                <li>
                  <Link href="/map" className="cr-footer-link hover:text-[var(--ink)]">
                    Neighborhood map
                  </Link>
                </li>
                <li>
                  <Link href="/activity" className="cr-footer-link hover:text-[var(--ink)]">
                    Submitted reports
                  </Link>
                </li>
                <li>
                  <Link href="/install" className="cr-footer-link hover:text-[var(--ink)]">
                    Install mobile app
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="cr-footer-link hover:text-[var(--ink)]">
                    Resident &amp; agency sign in
                  </Link>
                </li>
                <li>
                  <Link href="/admin" className="cr-footer-link hover:text-[var(--ink)]">
                    Agency admin portal
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h2 className="text-xs font-semibold text-[var(--ink)]">
                Local portals &amp; info
              </h2>
              <ul className="space-y-0.5 text-xs text-[var(--muted)]">
                <li>
                  <a
                    href="https://www.usa.gov/local-governments"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cr-footer-link hover:text-[var(--ink)]"
                  >
                    USA.gov Local Governments
                  </a>
                </li>
                <li>
                  <a
                    href="https://www.usa.gov/state-governments"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cr-footer-link hover:text-[var(--ink)]"
                  >
                    USA.gov State Governments
                  </a>
                </li>
                <li>
                  <a
                    href="https://highways.dot.gov/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="cr-footer-link hover:text-[var(--ink)]"
                  >
                    Federal Highway Administration
                  </a>
                </li>
                <li>
                  <Link href="/privacy" className="cr-footer-link hover:text-[var(--ink)]">
                    Privacy policy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/privacy?tab=technical"
                    className="cr-footer-link hover:text-[var(--ink)]"
                  >
                    Technical details
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </footer>

      <BackToTop />
    </div>
  );
}
