"use client";

import { useReducedMotion } from "motion/react";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import { EASE_IN, EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";

export const SPLIT_FLAP_CHARACTERS = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:.,-/!?&'+";

export type SplitFlapAlign = "left" | "right" | "center";

export interface SplitFlapProps {
  value: string;
  length?: number;
  align?: SplitFlapAlign;
  initialValue?: string;
  characters?: string;
  maxFlips?: number;
  flipDuration?: number;
  stagger?: number;
  delay?: number;
  onSettled?: () => void;
  className?: string;
  tileClassName?: string;
}

function toEasing(curve: readonly number[]) {
  return `cubic-bezier(${curve.join(", ")})`;
}

const FALL_EASING = toEasing(EASE_IN);
const LAND_EASING = toEasing(EASE_OUT);
const SWING_EASING = "cubic-bezier(0.3, 0.3, 0.8, 0.6)";

const SPIN_PACE = 0.7;
const LAND_STRETCH = 1.9;
const BOUNCE_DEG = 14;
const JITTER = 0.14;

function jitter(seed: number, step: number) {
  const noise = Math.sin(seed * 12.9898 + step * 78.233) * 43758.5453;
  return 1 + ((noise - Math.floor(noise)) * 2 - 1) * JITTER;
}

function layout(text: string, length: number, align: SplitFlapAlign) {
  const upper = text.toUpperCase().slice(0, length);
  const space = Math.max(0, length - upper.length);
  const before =
    align === "right" ? space : align === "center" ? Math.floor(space / 2) : 0;
  return " ".repeat(before) + upper + " ".repeat(space - before);
}

function nextCharacter(
  from: string,
  to: string,
  characters: string,
  maxFlips: number
) {
  const size = characters.length;
  const target = characters.indexOf(to);
  if (target === -1) return to;
  const current = characters.indexOf(from);
  const distance = current === -1 ? size : (target - current + size) % size;
  if (distance > maxFlips) {
    return characters[(target - maxFlips + 1 + size) % size];
  }
  return characters[(current + 1) % size];
}

type TileOptions = {
  characters: string;
  maxFlips: number;
  flipDuration: number;
  startDelay: number;
  reduceMotion: boolean;
};

type TileProps = TileOptions & {
  seed: number;
  initial: string;
  target: string;
  className?: string;
  onSettled: () => void;
};

function Half({
  side,
  flap,
  shade,
  textRef,
  shadeRef,
  flapRef,
  initial,
}: {
  side: "top" | "bottom";
  flap?: boolean;
  shade?: boolean;
  textRef: RefObject<HTMLSpanElement | null>;
  shadeRef?: RefObject<HTMLSpanElement | null>;
  flapRef?: RefObject<HTMLSpanElement | null>;
  initial: string;
}) {
  const top = side === "top";
  return (
    <span
      ref={flapRef}
      className={cn(
        "absolute inset-x-0 h-1/2 overflow-hidden bg-inherit [backface-visibility:hidden]",
        top
          ? "top-0 origin-bottom rounded-t-[inherit]"
          : "bottom-0 origin-top rounded-b-[inherit]",
        flap && "invisible"
      )}
    >
      <span
        ref={textRef}
        className={cn(
          "absolute inset-x-0 flex h-[200%] items-center justify-center",
          top ? "top-0" : "bottom-0"
        )}
      >
        {initial}
      </span>
      {shade ? (
        <span ref={shadeRef} className="absolute inset-0 bg-black opacity-0" />
      ) : null}
    </span>
  );
}

function Tile({
  seed,
  initial,
  target,
  className,
  onSettled,
  characters,
  maxFlips,
  flipDuration,
  startDelay,
  reduceMotion,
}: TileProps) {
  const staticTop = useRef<HTMLSpanElement>(null);
  const staticBottom = useRef<HTMLSpanElement>(null);
  const fallFlap = useRef<HTMLSpanElement>(null);
  const fallText = useRef<HTMLSpanElement>(null);
  const fallShade = useRef<HTMLSpanElement>(null);
  const landFlap = useRef<HTMLSpanElement>(null);
  const landText = useRef<HTMLSpanElement>(null);
  const landShade = useRef<HTMLSpanElement>(null);
  const topShade = useRef<HTMLSpanElement>(null);
  const bottomShade = useRef<HTMLSpanElement>(null);

  const shown = useRef(initial);
  const goal = useRef(target);
  const running = useRef(false);
  const options = useRef<TileOptions & { onSettled: () => void }>({
    characters,
    maxFlips,
    flipDuration,
    startDelay,
    reduceMotion,
    onSettled,
  });

  useEffect(() => {
    options.current = {
      characters,
      maxFlips,
      flipDuration,
      startDelay,
      reduceMotion,
      onSettled,
    };
  });

  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  useEffect(() => {
    goal.current = target;
    if (running.current) return;
    if (shown.current === target) {
      options.current.onSettled();
      return;
    }

    let cancelled = false;
    const animations: Animation[] = [];
    running.current = true;

    const setText = (ref: RefObject<HTMLSpanElement | null>, text: string) => {
      if (ref.current) ref.current.textContent = text;
    };
    const setFlaps = (visible: boolean) => {
      for (const flap of [fallFlap.current, landFlap.current]) {
        if (flap) flap.style.visibility = visible ? "visible" : "hidden";
      }
    };
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = setTimeout(() => {
          timers.delete(id);
          resolve();
        }, ms);
        timers.add(id);
      });
    const play = (
      element: HTMLElement | null,
      keyframes: Keyframe[],
      duration: number
    ) => {
      if (element && typeof element.animate === "function") {
        animations.push(
          element.animate(keyframes, { duration, fill: "forwards" })
        );
      }
      return sleep(duration);
    };
    const clear = () => {
      for (const animation of animations.splice(0)) animation.cancel();
    };

    const flipOnce = async (
      from: string,
      to: string,
      last: boolean,
      step: number
    ) => {
      const { flipDuration: seconds, reduceMotion: still } = options.current;
      if (still) {
        setText(staticTop, to);
        setText(staticBottom, to);
        return;
      }
      const pace = seconds * 1000 * jitter(seed, step);
      const fall = last ? pace : pace * SPIN_PACE;
      const land = last ? pace * LAND_STRETCH : pace * SPIN_PACE;
      setText(staticTop, to);
      setText(staticBottom, from);
      setText(fallText, from);
      setText(landText, to);
      setFlaps(true);
      await Promise.all([
        play(
          fallFlap.current,
          [
            { transform: "rotateX(0deg)", easing: FALL_EASING },
            { transform: "rotateX(-90deg)" },
          ],
          fall
        ),
        play(
          fallShade.current,
          [{ opacity: 0, easing: FALL_EASING }, { opacity: 0.4 }],
          fall
        ),
        play(
          topShade.current,
          [{ opacity: 0.3, easing: FALL_EASING }, { opacity: 0 }],
          fall
        ),
        play(
          bottomShade.current,
          [{ opacity: 0, easing: FALL_EASING }, { opacity: 0.25 }],
          fall
        ),
        play(
          staticBottom.current,
          [
            { filter: "brightness(0.78)", easing: LAND_EASING },
            { filter: "brightness(1)" },
          ],
          120
        ),
      ]);
      if (cancelled) return;
      await Promise.all([
        play(
          landFlap.current,
          last
            ? [
                { transform: "rotateX(90deg)", easing: SWING_EASING },
                {
                  transform: "rotateX(0deg)",
                  offset: 0.55,
                  easing: LAND_EASING,
                },
                {
                  transform: `rotateX(${BOUNCE_DEG}deg)`,
                  offset: 0.75,
                  easing: FALL_EASING,
                },
                { transform: "rotateX(0deg)" },
              ]
            : [
                { transform: "rotateX(90deg)", easing: SWING_EASING },
                { transform: "rotateX(0deg)" },
              ],
          land
        ),
        play(
          landShade.current,
          last
            ? [
                { opacity: 0.4, easing: SWING_EASING },
                { opacity: 0, offset: 0.55 },
                { opacity: 0.08, offset: 0.75 },
                { opacity: 0 },
              ]
            : [{ opacity: 0.4, easing: SWING_EASING }, { opacity: 0 }],
          land
        ),
      ]);
      if (cancelled) return;
      setText(staticBottom, to);
      setFlaps(false);
      clear();
    };

    const run = async () => {
      const wait = options.current.reduceMotion
        ? 0
        : options.current.startDelay * 1000;
      if (wait > 0) await sleep(wait);
      let step = 0;
      while (!cancelled && shown.current !== goal.current) {
        const { characters: drum, maxFlips: most } = options.current;
        const next = options.current.reduceMotion
          ? goal.current
          : nextCharacter(shown.current, goal.current, drum, Math.max(1, most));
        await flipOnce(shown.current, next, next === goal.current, step++);
        if (cancelled) return;
        shown.current = next;
      }
      running.current = false;
      stop.current = null;
      options.current.onSettled();
    };

    stop.current = () => {
      cancelled = true;
      running.current = false;
      for (const id of timers) clearTimeout(id);
      timers.clear();
      clear();
      setFlaps(false);
      setText(staticTop, shown.current);
      setText(staticBottom, shown.current);
    };
    void run();
  }, [target, seed]);

  return (
    <span
      data-slot="split-flap-tile"
      className={cn(
        "relative inline-block h-[1.45em] w-[1.02em] shrink-0 rounded-[0.16em] border border-[var(--border)] bg-[var(--ink)] text-[var(--surface)] [perspective:4em]",
        className
      )}
    >
      <Half
        side="top"
        shade
        textRef={staticTop}
        shadeRef={topShade}
        initial={initial}
      />
      <Half
        side="bottom"
        shade
        textRef={staticBottom}
        shadeRef={bottomShade}
        initial={initial}
      />
      <Half
        side="top"
        flap
        shade
        flapRef={fallFlap}
        textRef={fallText}
        shadeRef={fallShade}
        initial={initial}
      />
      <Half
        side="bottom"
        flap
        shade
        flapRef={landFlap}
        textRef={landText}
        shadeRef={landShade}
        initial={initial}
      />
      <span className="pointer-events-none absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2 bg-[var(--surface)]/35" />
    </span>
  );
}

export function SplitFlap({
  value,
  length,
  align = "left",
  initialValue,
  characters = SPLIT_FLAP_CHARACTERS,
  maxFlips = 8,
  flipDuration = 0.065,
  stagger = 0.025,
  delay = 0,
  onSettled,
  className,
  tileClassName,
}: SplitFlapProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const size = length ?? value.length;
  const text = layout(value, size, align);
  const start = layout(initialValue ?? value, size, align);

  const settledRef = useRef(onSettled);
  useEffect(() => {
    settledRef.current = onSettled;
  });

  const pending = useRef(new Set<number>());
  const textRef = useRef(start);
  if (textRef.current !== text) {
    textRef.current = text;
    pending.current = new Set(Array.from({ length: size }, (_, index) => index));
  }

  const tileSettled = useCallback((index: number) => {
    const waiting = pending.current;
    if (!waiting.delete(index) || waiting.size > 0) return;
    settledRef.current?.();
  }, []);

  const settlers = useRef<Array<() => void>>([]);
  const settlerFor = (index: number) => {
    settlers.current[index] ??= () => tileSettled(index);
    return settlers.current[index];
  };

  return (
    <span
      data-slot="split-flap"
      className={cn(
        "inline-flex gap-[2px] font-mono font-semibold leading-none",
        className
      )}
    >
      <span className="sr-only">{value}</span>
      <span aria-hidden="true" className="inline-flex gap-[inherit]">
        {Array.from(text, (character, index) => (
          <Tile
            key={index}
            seed={index}
            initial={start[index] ?? " "}
            target={character}
            className={tileClassName}
            characters={characters}
            maxFlips={maxFlips}
            flipDuration={flipDuration}
            startDelay={delay + index * stagger}
            reduceMotion={reduceMotion}
            onSettled={settlerFor(index)}
          />
        ))}
      </span>
    </span>
  );
}
