"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { EASE_OUT, SPRING_LAYOUT, SPRING_PRESS } from "@/lib/ease";
import { useHoverCapable } from "@/lib/hooks/use-hover-capable";
import { cn } from "@/lib/utils";

const ARROW_OPACITY = [1, 0.78, 0.54, 0.32, 0.16] as const;

function DottedChevron({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 28" fill="none" aria-hidden="true" className={className}>
      <circle cx="4" cy="4" r="2" fill="currentColor" />
      <circle cx="10" cy="9" r="2" fill="currentColor" />
      <circle cx="16" cy="14" r="2" fill="currentColor" />
      <circle cx="10" cy="19" r="2" fill="currentColor" />
      <circle cx="4" cy="24" r="2" fill="currentColor" />
    </svg>
  );
}

export interface ExpandingArrowCtaProps {
  href?: string;
  onClick?: () => void;
  variant?: "accent" | "brand";
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}

export function ExpandingArrowCta({
  href,
  onClick,
  variant = "accent",
  children,
  className,
  disabled = false,
}: ExpandingArrowCtaProps) {
  const reduce = useReducedMotion();
  const canHover = useHoverCapable();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const active = !disabled && ((canHover && hovered) || focused);
  const layoutTransition = reduce ? { duration: 0 } : SPRING_LAYOUT;

  const surfaceClass =
    variant === "brand"
      ? "bg-[var(--brand)] text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
      : "bg-[var(--accent)] text-[var(--accent-fg)] hover:bg-[var(--accent-hover)]";

  const pillClass =
    variant === "brand"
      ? "bg-[var(--brand-fg)] text-[var(--brand)]"
      : "bg-[var(--accent-fg)] text-[var(--accent)]";

  const inner = (
    <motion.span
      whileTap={reduce || disabled ? undefined : { scale: 0.97 }}
      transition={SPRING_PRESS}
      className={cn(
        "relative inline-flex h-[48px] min-w-[214px] items-center justify-center overflow-hidden rounded-full p-1 select-none transition-colors",
        surfaceClass,
        disabled && "pointer-events-none opacity-50",
        className
      )}
    >
      <motion.span
        layout="size"
        aria-hidden="true"
        transition={layoutTransition}
        style={{
          width: active ? "calc(100% - 8px)" : 38,
          borderRadius: 9999,
        }}
        className={cn(
          "absolute inset-y-1 left-1 z-10 overflow-hidden shadow-sm",
          pillClass
        )}
      >
        <motion.span
          animate={{ opacity: active ? 0 : 1 }}
          transition={{ duration: reduce ? 0 : 0.1, ease: EASE_OUT }}
          className="absolute inset-0 grid place-items-center"
        >
          <DottedChevron className="h-[18px] w-[13px]" />
        </motion.span>

        <span className="absolute inset-0 flex items-center justify-around px-3">
          {ARROW_OPACITY.map((opacity, index) => (
            <motion.span
              key={opacity}
              animate={{
                opacity: active ? opacity : 0,
                transform:
                  active && !reduce ? "translateX(0px)" : "translateX(-6px)",
              }}
              transition={{
                duration: reduce ? 0 : 0.18,
                delay: active && !reduce ? 0.03 + index * 0.025 : 0,
                ease: EASE_OUT,
              }}
              className="inline-grid place-items-center"
            >
              <DottedChevron className="h-[18px] w-[13px]" />
            </motion.span>
          ))}
        </span>
      </motion.span>

      <motion.span
        animate={{
          opacity: active ? 0 : 1,
          transform: active && !reduce ? "translateX(6px)" : "translateX(0px)",
        }}
        transition={{ duration: reduce ? 0 : 0.12, ease: EASE_OUT }}
        className="relative z-0 ml-[46px] mr-4 whitespace-nowrap text-sm font-semibold tracking-tight"
      >
        {children}
      </motion.span>
    </motion.span>
  );

  if (href) {
    return (
      <Link
        href={href}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="inline-flex rounded-full focus-visible:outline-offset-2"
      >
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      className="inline-flex rounded-full focus-visible:outline-offset-2"
    >
      {inner}
    </button>
  );
}
