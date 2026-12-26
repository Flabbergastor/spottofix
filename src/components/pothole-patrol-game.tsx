"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const BEST_SCORE_KEY = "civicroute:road-crew-best";

interface ThemePalette {
  bg: string;
  surface: string;
  subtle: string;
  ink: string;
  muted: string;
  brand: string;
  brandFg: string;
  accent: string;
  border: string;
}

function readPalette(): ThemePalette {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  return {
    bg: v("--bg", "#f7f5f0"),
    surface: v("--surface", "#ffffff"),
    subtle: v("--subtle", "#ece8df"),
    ink: v("--ink", "#172026"),
    muted: v("--muted", "#49555d"),
    brand: v("--brand", "#145a46"),
    brandFg: v("--brand-fg", "#ffffff"),
    accent: v("--accent", "#b83b17"),
    border: v("--border", "#c6c1b5"),
  };
}

interface Obstacle {
  x: number;
  kind: "pothole" | "cone";
  width: number;
  height: number;
  passed: boolean;
}

interface BadgeToken {
  x: number;
  y: number;
  collected: boolean;
}

interface GameState {
  phase: "ready" | "playing" | "paused" | "gameover";
  truckY: number;
  truckVy: number;
  groundY: number;
  speed: number;
  score: number;
  distScore: number;
  roadOffset: number;
  spawnTimer: number;
  obstacles: Obstacle[];
  badges: BadgeToken[];
  wheelRot: number;
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

function ReducedMotionPatchGame({
  best,
  onNewBest,
  compact,
}: {
  best: number;
  onNewBest: (score: number) => void;
  compact: boolean;
}) {
  const [score, setScore] = useState(0);
  const [activeIdx, setActiveIdx] = useState<number>(4);
  const [paused, setPaused] = useState(false);

  const handlePatch = (idx: number) => {
    if (paused) return;
    if (idx !== activeIdx) return;
    const nextScore = score + 10;
    setScore(nextScore);
    if (nextScore > best) onNewBest(nextScore);
    let next = Math.floor(Math.random() * 9);
    if (next === activeIdx) next = (activeIdx + 1) % 9;
    setActiveIdx(next);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <span className="font-semibold text-[var(--ink)]">
          Road Crew Run (Click to Patch)
        </span>
        <div className="flex items-center gap-3 text-[var(--muted)] cr-tabular">
          <span>
            Score <strong className="text-[var(--ink)]">{score}</strong>
          </span>
          <span>
            Best <strong className="text-[var(--brand)]">{best}</strong>
          </span>
        </div>
      </div>

      <div
        className={`grid grid-cols-3 gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-3 ${
          compact ? "max-w-[300px] mx-auto" : "max-w-[360px] mx-auto"
        }`}
      >
        {Array.from({ length: 9 }, (_, idx) => {
          const isPothole = idx === activeIdx;
          return (
            <button
              key={idx}
              type="button"
              disabled={paused}
              onClick={() => handlePatch(idx)}
              aria-label={isPothole ? "Patch highlighted pothole (+10)" : "Clean road tile"}
              className={`min-h-[56px] rounded-md border text-xs font-semibold transition-colors ${
                isPothole
                  ? "border-[var(--accent)] bg-[var(--hazard-bg)] text-[var(--hazard-fg)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
              }`}
            >
              {isPothole ? "Patch" : "Clear"}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
        <span>Tap highlighted potholes to patch them for +10 points.</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="min-h-[40px] rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
          >
            {paused ? "Resume" : "Pause"}
          </button>
          <button
            type="button"
            onClick={() => {
              setScore(0);
              setPaused(false);
            }}
            className="min-h-[40px] rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}

export function PotholePatrolGame({
  mode = "compact",
}: {
  mode?: "compact" | "full";
}) {
  const isCompact = mode === "compact";
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const paletteRef = useRef<ThemePalette | null>(null);

  const [reduceMotion, setReduceMotion] = useState(false);
  const [phase, setPhase] = useState<"ready" | "playing" | "paused" | "gameover">("ready");
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);

  const stateRef = useRef<GameState>({
    phase: "ready",
    truckY: 0,
    truckVy: 0,
    groundY: isCompact ? 156 : 210,
    speed: 245,
    score: 0,
    distScore: 0,
    roadOffset: 0,
    spawnTimer: 1.0,
    obstacles: [],
    badges: [],
    wheelRot: 0,
  });

  const bestRef = useRef(0);
  const logicalW = isCompact ? 540 : 720;
  const logicalH = isCompact ? 196 : 260;
  const groundY = logicalH - (isCompact ? 38 : 48);
  const truckX = isCompact ? 76 : 104;
  const truckW = isCompact ? 46 : 56;
  const truckH = isCompact ? 26 : 32;

  const persistBest = useCallback((nextBest: number) => {
    bestRef.current = nextBest;
    setBest(nextBest);
    try {
      window.localStorage.setItem(BEST_SCORE_KEY, String(nextBest));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    setReduceMotion(
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
    try {
      const saved = Number(window.localStorage.getItem(BEST_SCORE_KEY) || "0");
      if (Number.isFinite(saved) && saved > 0) {
        bestRef.current = saved;
        setBest(saved);
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const resetRound = useCallback(() => {
    stateRef.current = {
      phase: "playing",
      truckY: groundY - truckH,
      truckVy: 0,
      groundY,
      speed: isCompact ? 245 : 275,
      score: 0,
      distScore: 0,
      roadOffset: 0,
      spawnTimer: 0.95,
      obstacles: [],
      badges: [],
      wheelRot: 0,
    };
    setScore(0);
    setPhase("playing");
  }, [groundY, isCompact, truckH]);

  const jumpOrStart = useCallback(() => {
    const s = stateRef.current;
    if (s.phase === "ready" || s.phase === "gameover") {
      resetRound();
      stateRef.current.truckVy = isCompact ? -480 : -540;
      return;
    }
    if (s.phase === "paused") {
      s.phase = "playing";
      setPhase("playing");
      return;
    }
    const onGround = s.truckY >= groundY - truckH - 2;
    if (onGround) {
      s.truckVy = isCompact ? -485 : -545;
    }
  }, [groundY, isCompact, resetRound, truckH]);

  const togglePause = useCallback(() => {
    const s = stateRef.current;
    if (s.phase === "playing") {
      s.phase = "paused";
      setPhase("paused");
    } else if (s.phase === "paused") {
      s.phase = "playing";
      setPhase("playing");
      lastTimeRef.current = performance.now();
    }
  }, []);

  const drawFrame = useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const p = paletteRef.current ?? readPalette();
      const s = stateRef.current;

      // Sky / background
      ctx.fillStyle = p.bg;
      ctx.fillRect(0, 0, logicalW, logicalH);

      // Subtle horizon skyline silhouettes
      ctx.fillStyle = p.subtle;
      const horizonY = groundY - 2;
      const bShift = (s.roadOffset * 0.22) % 180;
      for (let bx = -180; bx < logicalW + 180; bx += 90) {
        const x = bx - bShift;
        ctx.fillRect(x + 8, horizonY - 24, 28, 24);
        ctx.fillRect(x + 42, horizonY - 38, 22, 38);
        ctx.fillRect(x + 68, horizonY - 18, 16, 18);
      }

      // Road bed
      ctx.fillStyle = p.subtle;
      ctx.fillRect(0, groundY, logicalW, logicalH - groundY);

      // Road top curb line
      ctx.strokeStyle = p.border;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(logicalW, groundY);
      ctx.stroke();

      // Dashed lane markings
      ctx.fillStyle = p.muted;
      const dashPeriod = 54;
      const dashOffset = s.roadOffset % dashPeriod;
      const laneY = groundY + (logicalH - groundY) * 0.52;
      for (let x = -dashPeriod; x < logicalW + dashPeriod; x += dashPeriod) {
        ctx.globalAlpha = 0.45;
        ctx.fillRect(x - dashOffset, laneY, 26, 3);
      }
      ctx.globalAlpha = 1;

      // Obstacles (potholes & cones)
      for (const obs of s.obstacles) {
        if (obs.kind === "pothole") {
          ctx.fillStyle = p.ink;
          ctx.beginPath();
          ctx.ellipse(
            obs.x + obs.width / 2,
            groundY + 7,
            obs.width / 2,
            8,
            0,
            0,
            Math.PI * 2
          );
          ctx.fill();
          ctx.strokeStyle = p.accent;
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          // Safety cone
          const cx = obs.x + obs.width / 2;
          ctx.fillStyle = p.accent;
          ctx.beginPath();
          ctx.moveTo(cx, groundY - obs.height);
          ctx.lineTo(obs.x + obs.width - 2, groundY + 2);
          ctx.lineTo(obs.x + 2, groundY + 2);
          ctx.closePath();
          ctx.fill();

          // White reflective stripe
          ctx.fillStyle = p.surface;
          ctx.fillRect(cx - 5, groundY - obs.height * 0.52, 10, 4);
          // Cone base
          ctx.fillStyle = p.ink;
          ctx.fillRect(obs.x, groundY - 2, obs.width, 5);
        }
      }

      // Collectible emerald civic route badges (+10)
      for (const badge of s.badges) {
        if (badge.collected) continue;
        ctx.save();
        ctx.translate(badge.x, badge.y);
        ctx.fillStyle = p.brand;
        ctx.beginPath();
        ctx.arc(0, 0, isCompact ? 9 : 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = p.surface;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = p.brandFg;
        ctx.font = `bold ${isCompact ? 9 : 10}px ui-monospace, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("+", 0, 0.5);
        ctx.restore();
      }

      // CivicRoute utility truck
      const ty = s.truckY;
      ctx.save();
      ctx.translate(truckX, ty);

      // Cargo box
      ctx.fillStyle = p.brand;
      ctx.fillRect(0, 2, truckW * 0.68, truckH - 6);
      // Cab
      ctx.fillStyle = p.ink;
      ctx.beginPath();
      ctx.moveTo(truckW * 0.68, 7);
      ctx.lineTo(truckW * 0.9, 7);
      ctx.lineTo(truckW, truckH * 0.56);
      ctx.lineTo(truckW, truckH - 4);
      ctx.lineTo(truckW * 0.68, truckH - 4);
      ctx.closePath();
      ctx.fill();

      // Windshield
      ctx.fillStyle = p.surface;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(truckW * 0.72, 10, truckW * 0.16, 7);
      ctx.globalAlpha = 1;

      // Side emblem stripe
      ctx.fillStyle = p.accent;
      ctx.fillRect(4, truckH * 0.44, truckW * 0.56, 3);

      // Wheels
      const wheelR = isCompact ? 5.5 : 6.5;
      for (const wx of [truckW * 0.24, truckW * 0.78]) {
        ctx.save();
        ctx.translate(wx, truckH - 2);
        ctx.rotate(s.wheelRot);
        ctx.fillStyle = p.ink;
        ctx.beginPath();
        ctx.arc(0, 0, wheelR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.surface;
        ctx.fillRect(-wheelR * 0.45, -1.2, wheelR * 0.9, 2.4);
        ctx.restore();
      }
      ctx.restore();

      // Canvas overlays for ready / paused / gameover
      if (s.phase !== "playing") {
        ctx.fillStyle = p.surface;
        ctx.globalAlpha = 0.86;
        const boxW = Math.min(logicalW - 36, isCompact ? 320 : 380);
        const boxH = isCompact ? 68 : 78;
        const bx = (logicalW - boxW) / 2;
        const by = (groundY - boxH) / 2 - 4;
        ctx.fillRect(bx, by, boxW, boxH);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = p.border;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, boxW, boxH);

        ctx.fillStyle = p.ink;
        ctx.font = `700 ${isCompact ? 15 : 17}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const heading =
          s.phase === "ready"
            ? "Press Space or tap to roll out"
            : s.phase === "paused"
              ? "Paused"
              : `Run complete: ${Math.floor(s.score)} pts`;
        ctx.fillText(heading, logicalW / 2, by + boxH * 0.38);

        ctx.fillStyle = p.muted;
        ctx.font = `500 ${isCompact ? 11.5 : 12.5}px system-ui, sans-serif`;
        const sub =
          s.phase === "ready"
            ? "Dodge potholes and cones. Grab + badges."
            : s.phase === "paused"
              ? "Press Space, tap, or click Resume."
              : "Tap canvas or press Space to play again.";
        ctx.fillText(sub, logicalW / 2, by + boxH * 0.72);
      }
    },
    [groundY, isCompact, logicalH, logicalW, truckH, truckW, truckX]
  );

  useEffect(() => {
    if (reduceMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(logicalW * dpr);
    canvas.height = Math.round(logicalH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    paletteRef.current = readPalette();
    stateRef.current.groundY = groundY;
    stateRef.current.truckY = groundY - truckH;

    const observer = new MutationObserver(() => {
      paletteRef.current = readPalette();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    lastTimeRef.current = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;
      const s = stateRef.current;

      if (s.phase === "playing") {
        s.speed = Math.min(isCompact ? 460 : 510, s.speed + dt * 6.5);
        s.roadOffset += s.speed * dt;
        s.wheelRot += dt * (s.speed / 28);

        // Gravity physics
        const gravity = isCompact ? 1480 : 1620;
        s.truckVy += gravity * dt;
        s.truckY += s.truckVy * dt;
        if (s.truckY >= groundY - truckH) {
          s.truckY = groundY - truckH;
          s.truckVy = 0;
        }

        // Spawn obstacles
        s.spawnTimer -= dt;
        if (s.spawnTimer <= 0) {
          const isCone = Math.random() > 0.48;
          const obsW = isCone ? (isCompact ? 20 : 24) : isCompact ? 34 : 42;
          const obsH = isCone ? (isCompact ? 26 : 32) : 10;
          s.obstacles.push({
            x: logicalW + 24,
            kind: isCone ? "cone" : "pothole",
            width: obsW,
            height: obsH,
            passed: false,
          });
          if (Math.random() > 0.42) {
            s.badges.push({
              x: logicalW + 24 + obsW / 2,
              y: groundY - (isCompact ? 62 : 76) - Math.random() * 20,
              collected: false,
            });
          }
          const baseGap = isCompact ? 1.15 : 1.1;
          const speedScale = Math.max(0.58, 250 / s.speed);
          s.spawnTimer = baseGap * speedScale + Math.random() * 0.42;
        }

        // Update obstacles & check collisions
        const tx1 = truckX + 6;
        const ty1 = s.truckY + 5;
        const tx2 = truckX + truckW - 5;
        const ty2 = s.truckY + truckH - 2;

        for (const obs of s.obstacles) {
          obs.x -= s.speed * dt;
          if (obs.kind === "cone") {
            const ox1 = obs.x + 5;
            const oy1 = groundY - obs.height + 5;
            const ox2 = obs.x + obs.width - 5;
            const oy2 = groundY;
            if (tx2 > ox1 && tx1 < ox2 && ty2 > oy1 && ty1 < oy2) {
              s.phase = "gameover";
              setPhase("gameover");
              if (Math.floor(s.score) > bestRef.current) {
                persistBest(Math.floor(s.score));
              }
            }
          } else {
            const ox1 = obs.x + 5;
            const ox2 = obs.x + obs.width - 5;
            const onGround = ty2 >= groundY - 4;
            if (onGround && tx2 > ox1 && tx1 < ox2) {
              s.phase = "gameover";
              setPhase("gameover");
              if (Math.floor(s.score) > bestRef.current) {
                persistBest(Math.floor(s.score));
              }
            }
          }
        }
        s.obstacles = s.obstacles.filter((o) => o.x + o.width > -30);

        // Update badges
        for (const b of s.badges) {
          b.x -= s.speed * dt;
          if (!b.collected) {
            const cx = Math.max(tx1, Math.min(b.x, tx2));
            const cy = Math.max(ty1, Math.min(b.y, ty2));
            const distSq = (b.x - cx) ** 2 + (b.y - cy) ** 2;
            if (distSq <= (isCompact ? 13 : 15) ** 2) {
              b.collected = true;
              s.score += 10;
            }
          }
        }
        s.badges = s.badges.filter((b) => b.x > -30 && !b.collected);

        // Distance score
        if (s.phase === "playing") {
          s.distScore += dt * 10;
          const total = Math.floor(s.distScore);
          const badgePts = s.score - Math.floor(s.score % 10);
          const prevDist = Math.floor(s.distScore - dt * 10);
          if (total > prevDist) {
            s.score += total - prevDist;
            const floored = Math.floor(s.score);
            setScore(floored);
            if (floored > bestRef.current) {
              persistBest(floored);
            }
          } else if (badgePts !== s.score) {
            setScore(Math.floor(s.score));
          }
        }
      }

      drawFrame(ctx);
      rafRef.current = window.requestAnimationFrame(step);
    };

    rafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      observer.disconnect();
    };
  }, [drawFrame, groundY, isCompact, logicalH, logicalW, persistBest, reduceMotion, truckH, truckW, truckX]);

  useEffect(() => {
    if (reduceMotion) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
        e.preventDefault();
        jumpOrStart();
      } else if (e.code === "KeyP") {
        togglePause();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [jumpOrStart, reduceMotion, togglePause]);

  if (reduceMotion) {
    return (
      <ReducedMotionPatchGame
        best={best}
        onNewBest={persistBest}
        compact={isCompact}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <span className="font-semibold text-[var(--ink)]">Road Crew Run</span>
        <div className="flex items-center gap-3 text-[var(--muted)] cr-tabular">
          <span>
            Score <strong className="text-[var(--ink)]">{score}</strong>
          </span>
          <span>
            Best <strong className="text-[var(--brand)]">{best}</strong>
          </span>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Road Crew Run mini-game: press Space or tap to jump over potholes and cones"
        tabIndex={0}
        onPointerDown={(e) => {
          e.preventDefault();
          jumpOrStart();
        }}
        className={`w-full rounded-lg border border-[var(--border)] bg-[var(--bg)] touch-manipulation select-none cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--brand)] ${
          isCompact ? "aspect-[540/196]" : "aspect-[720/260]"
        }`}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
        <span>Space / Up / Tap to jump. Collect emerald + badges for 10 pts.</span>
        <div className="flex items-center gap-2">
          {phase === "playing" || phase === "paused" ? (
            <button
              type="button"
              onClick={togglePause}
              className="min-h-[40px] rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
            >
              {phase === "paused" ? "Resume" : "Pause"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => jumpOrStart()}
            className="min-h-[40px] rounded-md bg-[var(--brand)] px-3.5 font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
          >
            {phase === "gameover" ? "Play again" : phase === "playing" ? "Jump" : "Start"}
          </button>
        </div>
      </div>
    </div>
  );
}
