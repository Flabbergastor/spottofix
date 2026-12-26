"use client";

import { useRef, useState, type PointerEvent } from "react";

export function BeforeAfterSlider({
  beforeSrc,
  afterSrc,
  beforeAlt = "Before repair",
  afterAlt = "After repair",
  className = "",
}: {
  beforeSrc: string;
  afterSrc: string;
  beforeAlt?: string;
  afterAlt?: string;
  className?: string;
}) {
  const [pct, setPct] = useState(50);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const updateFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const raw = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setPct(Math.max(2, Math.min(98, Math.round(raw * 10) / 10)));
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released
    }
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-[var(--resolved-border)] bg-[var(--subtle)] select-none touch-none cursor-ew-resize"
      >
        {/* After image (bottom full layer) */}
        <img
          src={afterSrc}
          alt={afterAlt}
          width={640}
          height={400}
          draggable={false}
          className="h-full w-full object-cover pointer-events-none"
        />

        {/* Before image (clipped left overlay) */}
        <div
          className="absolute inset-0 overflow-hidden pointer-events-none"
          style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}
        >
          <img
            src={beforeSrc}
            alt={beforeAlt}
            width={640}
            height={400}
            draggable={false}
            className="h-full w-full object-cover"
          />
        </div>

        {/* Labels */}
        <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
          Before
        </span>
        <span className="pointer-events-none absolute right-2 top-2 rounded bg-[#047857]/90 px-2 py-0.5 text-[10px] font-semibold text-white">
          After
        </span>

        {/* Divider line & handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-[2px] -translate-x-1/2 bg-white shadow-[0_0_8px_rgba(0,0,0,0.45)]"
          style={{ left: `${pct}%` }}
        >
          <span className="absolute top-1/2 left-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-[var(--brand)] text-[10px] font-bold text-[var(--brand-fg)] shadow-md">
            ↔
          </span>
        </div>
      </div>

      {/* Accessible keyboard range control */}
      <label className="flex items-center gap-2 text-[10px] font-medium text-[var(--resolved-fg)] opacity-90">
        <span className="shrink-0">Compare repair</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(pct)}
          onChange={(e) => setPct(Number(e.target.value))}
          aria-label="Before and after repair comparison position"
          className="w-full accent-[var(--brand)]"
        />
        <span className="font-mono cr-tabular shrink-0">{Math.round(pct)}%</span>
      </label>
    </div>
  );
}
