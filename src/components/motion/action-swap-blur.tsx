"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { EASE_OUT, SPRING_SWAP } from "@/lib/ease";
import { cn } from "@/lib/utils";

export interface ActionSwapBlurProps {
  value: string;
  children: ReactNode;
  className?: string;
}

export function ActionSwapBlur({
  value,
  children,
  className,
}: ActionSwapBlurProps) {
  const reduce = useReducedMotion();

  return (
    <span
      className={cn(
        "relative inline-flex items-center overflow-hidden whitespace-nowrap",
        className
      )}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={
            reduce ? false : { opacity: 0, scale: 0.9, filter: "blur(2.5px)" }
          }
          animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={
            reduce
              ? undefined
              : {
                  opacity: 0,
                  scale: 0.96,
                  filter: "blur(2.5px)",
                  transition: { duration: 0.14, ease: EASE_OUT },
                }
          }
          transition={SPRING_SWAP}
          className="inline-flex items-center gap-1.5 will-change-[opacity,filter,transform]"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
