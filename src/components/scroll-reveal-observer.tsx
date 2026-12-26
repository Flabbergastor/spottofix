"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Applies smooth scroll-triggered IntersectionObserver reveals
 * (opacity: 0, translateY(30px) -> opacity: 1, translateY(0),
 *  0.8s cubic-bezier(0.25, 1, 0.5, 1)) automatically to direct
 * children of <main id="main-content"> AND micro-staggers any
 * [data-stagger-item] descendants (0ms / 90ms / 180ms / 270ms).
 *
 * The first direct child stays immediately visible above the fold.
 */
export function ScrollRevealObserver() {
  const pathname = usePathname();

  useEffect(() => {
    const main = document.getElementById("main-content");
    if (!main) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    const directChildren = Array.from(main.children).filter(
      (el): el is HTMLElement => el instanceof HTMLElement
    );
    const staggerItems = Array.from(
      main.querySelectorAll<HTMLElement>("[data-stagger-item]")
    );

    if (reducedMotion || typeof IntersectionObserver === "undefined") {
      [...directChildren, ...staggerItems].forEach((el) => {
        el.classList.remove("cr-reveal-pending");
        el.classList.add("cr-reveal-visible");
      });
      return;
    }

    const observed = new Set<HTMLElement>();
    let io: IntersectionObserver | null = null;
    let mo: MutationObserver | null = null;
    let fallbackTimer = 0;
    let mutationTimer = 0;

    const scan = (initial: boolean) => {
      const viewportHeight = window.innerHeight || 900;
      const direct = Array.from(main.children).filter(
        (el): el is HTMLElement => el instanceof HTMLElement
      );
      const staggers = Array.from(
        main.querySelectorAll<HTMLElement>("[data-stagger-item]")
      );

      if (initial) {
        direct.forEach((el, index) => {
          if (
            index === 0 ||
            el.hasAttribute("data-no-reveal") ||
            el.getAttribute("role") === "tablist" ||
            el.querySelector('[role="tablist"]')
          ) {
            el.classList.remove("cr-reveal-pending");
            el.classList.add("cr-reveal-visible");
            return;
          }
          const rect = el.getBoundingClientRect();
          if (rect.top < viewportHeight * 0.9) {
            el.classList.remove("cr-reveal-pending");
            el.classList.add("cr-reveal-visible");
            return;
          }
          if (!el.classList.contains("cr-reveal-visible")) {
            el.classList.add("cr-reveal-pending");
            observed.add(el);
            io?.observe(el);
          }
        });
      }

      staggers.forEach((el, idx) => {
        if (
          el.classList.contains("cr-reveal-visible") ||
          observed.has(el) ||
          el.hasAttribute("data-no-reveal") ||
          el.getAttribute("role") === "tablist"
        )
          return;
        const explicit = el.getAttribute("data-stagger-index");
        const slot = explicit !== null ? Number(explicit) : idx % 4;
        el.style.setProperty("--reveal-delay", `${Math.min(320, slot * 80)}ms`);

        const rect = el.getBoundingClientRect();
        if (rect.top < viewportHeight * 0.94 && !initial) {
          el.classList.add("cr-reveal-pending");
          window.requestAnimationFrame(() => {
            el.classList.add("cr-reveal-visible");
          });
          return;
        }
        if (rect.top < viewportHeight * 0.9 && initial) {
          el.classList.remove("cr-reveal-pending");
          el.classList.add("cr-reveal-visible");
          return;
        }
        el.classList.add("cr-reveal-pending");
        observed.add(el);
        io?.observe(el);
      });
    };

    const rafId = window.requestAnimationFrame(() => {
      io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              const target = entry.target as HTMLElement;
              target.classList.add("cr-reveal-visible");
              io?.unobserve(target);
            }
          });
        },
        {
          threshold: 0.08,
          rootMargin: "0px 0px -24px 0px",
        }
      );

      scan(true);

      mo = new MutationObserver(() => {
        if (mutationTimer) window.clearTimeout(mutationTimer);
        mutationTimer = window.setTimeout(() => scan(false), 60);
      });
      mo.observe(main, { childList: true, subtree: true });

      fallbackTimer = window.setTimeout(() => {
        observed.forEach((el) => el.classList.add("cr-reveal-visible"));
      }, 2400);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      io?.disconnect();
      mo?.disconnect();
      if (fallbackTimer) window.clearTimeout(fallbackTimer);
      if (mutationTimer) window.clearTimeout(mutationTimer);
    };
  }, [pathname]);

  return null;
}
