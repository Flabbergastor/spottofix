"use client";

import { useRef } from "react";
import { useTheme } from "./theme-provider";

/**
 * Animated SVG sun/moon morph toggle with circular View Transitions radial wipe,
 * inspired by @johuniq/animated-theme-toggle.
 */
export function AnimatedThemeToggle({ className = "" }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const isDark = theme === "dark";

  const handleClick = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      toggleTheme({
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
      });
    } else {
      toggleTheme();
    }
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleClick}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={isDark}
      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--subtle)] active:scale-95 transition-all duration-200 ${className}`}
    >
      <span className="relative flex h-5 w-5 items-center justify-center">
        {/* Sun icon (#3: rotate 90deg + scale 0.5 out / -90deg -> 0deg in) */}
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            opacity: isDark ? 0 : 1,
            transform: isDark ? "rotate(90deg) scale(0.5)" : "rotate(0deg) scale(1)",
            transition: isDark
              ? "opacity 140ms ease-in, transform 140ms ease-in"
              : "opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          <circle cx="12" cy="12" r="4.5" fill="currentColor" />
          <line x1="12" y1="2" x2="12" y2="4.2" />
          <line x1="12" y1="19.8" x2="12" y2="22" />
          <line x1="2" y1="12" x2="4.2" y2="12" />
          <line x1="19.8" y1="12" x2="22" y2="12" />
          <line x1="4.93" y1="4.93" x2="6.49" y2="6.49" />
          <line x1="17.51" y1="17.51" x2="19.07" y2="19.07" />
          <line x1="19.07" y1="4.93" x2="17.51" y2="6.49" />
          <line x1="6.49" y1="17.51" x2="4.93" y2="19.07" />
        </svg>

        {/* Moon icon (#3: incoming -90deg -> 0deg, outgoing 90deg) */}
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
          className="absolute inset-0 m-auto"
          style={{
            opacity: isDark ? 1 : 0,
            transform: isDark ? "rotate(0deg) scale(1)" : "rotate(-90deg) scale(0.5)",
            transition: isDark
              ? "opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), transform 220ms cubic-bezier(0.22, 1, 0.36, 1)"
              : "opacity 140ms ease-in, transform 140ms ease-in",
          }}
        >
          <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z" />
        </svg>
      </span>
    </button>
  );
}
