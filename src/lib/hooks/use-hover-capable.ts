"use client";

import { useEffect, useState } from "react";

/**
 * Returns true on devices with a fine pointer capable of hover.
 * Defaults to false during SSR and initial mount to avoid hydration mismatches.
 */
export function useHoverCapable(): boolean {
  const [canHover, setCanHover] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setCanHover(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return canHover;
}
