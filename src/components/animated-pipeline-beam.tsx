"use client";

import { useState } from "react";
import type { EntityType, TriageResult } from "@/lib/types";

interface AnimatedPipelineBeamProps {
  triaging: boolean;
  triageResult: TriageResult | null;
  activeEntityType?: EntityType | null;
}

/**
 * Interactive SVG + node beam diagram inspired by @dillionverma/animated-beam,
 * @abushaidislam7/animated-beam-integration, and @dharunkumar290/animated-beam.
 * Visualizes CivicRoute's deterministic PostGIS -> Vision -> Policy RAG ->
 * Dedupe pipeline flowing into City 311, HOA CC&R, or GDOT / Utility outputs.
 * Includes a pause control (R-39) and respects prefers-reduced-motion.
 */
export function AnimatedPipelineBeam({
  triaging,
  triageResult,
  activeEntityType,
}: AnimatedPipelineBeamProps) {
  const [paused, setPaused] = useState(false);

  const resolvedOutput =
    activeEntityType ?? triageResult?.routed_entity_type ?? null;
  const isCityActive =
    resolvedOutput === "city_311" || resolvedOutput === "county_311";
  const isHoaActive = resolvedOutput === "hoa";
  const isDotActive =
    resolvedOutput === "state_dot" || resolvedOutput === "utility";

  const stageMs = (match: string) =>
    triageResult?.agent_trace.find((t) => t.stage === match)?.latency_ms ?? null;

  const postgisMs = stageMs("Stage 0");
  const visionMs = stageMs("Stage 1");
  const ragMs = stageMs("Stage 2b");
  const dedupeMs = stageMs("Stage 3");

  const beamClass = `${triaging ? "cr-beam-line-fast" : "cr-beam-line"} ${
    paused ? "cr-beam-paused" : ""
  }`;

  const nodeTone = (isHighlighted: boolean, isWarn?: boolean) => {
    if (isWarn) {
      return "border-[var(--urgent-border)] bg-[var(--urgent-bg)] text-[var(--urgent-fg)]";
    }
    if (isHighlighted) {
      return "border-[var(--brand)] bg-[var(--city-bg)] text-[var(--city-fg)]";
    }
    return "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]";
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="cr-index text-[var(--muted)]">
          Multi-Agent Routing Graph
        </span>
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[11px] font-mono font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors"
        >
          <span
            aria-hidden="true"
            className="inline-block w-1.5 h-1.5 rounded-full"
            style={{
              backgroundColor: paused
                ? "var(--muted)"
                : triaging
                  ? "var(--accent)"
                  : "var(--brand)",
            }}
          />
          <span>{paused ? "Play beams" : "Pause beams"}</span>
        </button>
      </div>

      {/* Desktop/Tablet curved SVG beam flow */}
      <div className="hidden sm:block relative rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-4 overflow-hidden">
        <svg
          viewBox="0 0 640 206"
          className="w-full h-auto block"
          role="img"
          aria-label="Data flow diagram from Field Photo and GPS Pin through PostGIS ST_Contains, Vision Agent, Policy RAG and Dedupe into City 311, HOA CC&R, and GDOT or Utility destinations"
        >
          <defs>
            <linearGradient id="cr-beam-grad-brand" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.15" />
              <stop offset="55%" stopColor="var(--brand)" stopOpacity="1" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="1" />
            </linearGradient>
            <linearGradient id="cr-beam-grad-accent" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.2" />
              <stop offset="60%" stopColor="var(--accent)" stopOpacity="1" />
              <stop offset="100%" stopColor="var(--brand)" stopOpacity="0.95" />
            </linearGradient>
          </defs>

          {/* Base structural connector hairlines */}
          <g fill="none" stroke="var(--border-strong)" strokeOpacity="0.45" strokeWidth="1.5">
            <path d="M 118 62 C 156 62, 160 103, 198 103" />
            <path d="M 118 144 C 156 144, 160 103, 198 103" />
            <path d="M 316 103 L 348 103" />
            <path d="M 466 103 C 492 103, 494 42, 522 42" />
            <path d="M 466 103 L 522 103" />
            <path d="M 466 103 C 492 103, 494 164, 522 164" />
          </g>

          {/* Animated travelling beams */}
          <g fill="none" strokeWidth="2.4" strokeLinecap="round">
            <path
              d="M 118 62 C 156 62, 160 103, 198 103"
              stroke="url(#cr-beam-grad-brand)"
              className={beamClass}
            />
            <path
              d="M 118 144 C 156 144, 160 103, 198 103"
              stroke="url(#cr-beam-grad-accent)"
              className={beamClass}
              style={{ animationDelay: "0.4s" }}
            />
            <path
              d="M 316 103 L 348 103"
              stroke="url(#cr-beam-grad-brand)"
              className={beamClass}
              style={{ animationDelay: "0.8s" }}
            />
            <path
              d="M 466 103 C 492 103, 494 42, 522 42"
              stroke={
                isCityActive ? "url(#cr-beam-grad-accent)" : "url(#cr-beam-grad-brand)"
              }
              strokeOpacity={resolvedOutput && !isCityActive ? 0.18 : 1}
              className={beamClass}
              style={{ animationDelay: "1.1s" }}
            />
            <path
              d="M 466 103 L 522 103"
              stroke={
                isHoaActive ? "url(#cr-beam-grad-accent)" : "url(#cr-beam-grad-brand)"
              }
              strokeOpacity={resolvedOutput && !isHoaActive ? 0.18 : 1}
              className={beamClass}
              style={{ animationDelay: "1.35s" }}
            />
            <path
              d="M 466 103 C 492 103, 494 164, 522 164"
              stroke={
                isDotActive ? "url(#cr-beam-grad-accent)" : "url(#cr-beam-grad-brand)"
              }
              strokeOpacity={resolvedOutput && !isDotActive ? 0.18 : 1}
              className={beamClass}
              style={{ animationDelay: "1.6s" }}
            />
          </g>

          {/* Left Column: Inputs */}
          <g>
            <rect x="8" y="38" width="110" height="48" rx="8" fill="var(--surface)" stroke="var(--border-strong)" />
            <text x="63" y="59" textAnchor="middle" fill="var(--ink)" fontSize="11.5" fontWeight="700" fontFamily="Public Sans, sans-serif">Field Photo</text>
            <text x="63" y="74" textAnchor="middle" fill="var(--muted)" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">image/jpeg</text>

            <rect x="8" y="120" width="110" height="48" rx="8" fill="var(--surface)" stroke="var(--border-strong)" />
            <text x="63" y="141" textAnchor="middle" fill="var(--ink)" fontSize="11.5" fontWeight="700" fontFamily="Public Sans, sans-serif">GPS Pin</text>
            <text x="63" y="156" textAnchor="middle" fill="var(--muted)" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">SRID:4326</text>
          </g>

          {/* Center Column: PostGIS + Vision + RAG/Dedupe */}
          <g>
            <rect
              x="198"
              y="60"
              width="118"
              height="86"
              rx="10"
              fill={triaging ? "var(--city-bg)" : "var(--surface)"}
              stroke={triaging || triageResult ? "var(--brand)" : "var(--border-strong)"}
              strokeWidth="1.6"
            />
            <text x="257" y="83" textAnchor="middle" fill="var(--brand)" fontSize="9.5" fontWeight="600" fontFamily="IBM Plex Mono, monospace">00 + 01</text>
            <text x="257" y="101" textAnchor="middle" fill="var(--ink)" fontSize="11.5" fontWeight="700" fontFamily="Public Sans, sans-serif">PostGIS +</text>
            <text x="257" y="116" textAnchor="middle" fill="var(--ink)" fontSize="11.5" fontWeight="700" fontFamily="Public Sans, sans-serif">Vision Agent</text>
            <text x="257" y="133" textAnchor="middle" fill="var(--muted)" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">
              {postgisMs !== null && visionMs !== null
                ? `${postgisMs + visionMs}ms`
                : triaging
                  ? "running"
                  : "ready"}
            </text>

            <rect
              x="348"
              y="60"
              width="118"
              height="86"
              rx="10"
              fill={triageResult?.needs_verification ? "var(--urgent-bg)" : triaging ? "var(--city-bg)" : "var(--surface)"}
              stroke={triageResult?.needs_verification ? "var(--urgent-fg)" : triageResult ? "var(--brand)" : "var(--border-strong)"}
              strokeWidth="1.6"
            />
            <text x="407" y="83" textAnchor="middle" fill={triageResult?.needs_verification ? "var(--urgent-fg)" : "var(--brand)"} fontSize="9.5" fontWeight="600" fontFamily="IBM Plex Mono, monospace">02 + 03</text>
            <text x="407" y="101" textAnchor="middle" fill="var(--ink)" fontSize="11.5" fontWeight="700" fontFamily="Public Sans, sans-serif">Policy RAG +</text>
            <text x="407" y="116" textAnchor="middle" fill="var(--ink)" fontSize="11.5" fontWeight="700" fontFamily="Public Sans, sans-serif">50m Dedupe</text>
            <text x="407" y="133" textAnchor="middle" fill="var(--muted)" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">
              {ragMs !== null && dedupeMs !== null
                ? `${ragMs + dedupeMs}ms`
                : triaging
                  ? "running"
                  : "pgvector 768"}
            </text>
          </g>

          {/* Right Column: Destinations */}
          <g>
            <rect
              x="522"
              y="18"
              width="110"
              height="48"
              rx="8"
              fill={isCityActive ? "var(--city-bg)" : "var(--surface)"}
              stroke={isCityActive ? "var(--brand)" : "var(--border-strong)"}
              strokeWidth={isCityActive ? "2" : "1.2"}
            />
            <text x="577" y="39" textAnchor="middle" fill={isCityActive ? "var(--city-fg)" : "var(--ink)"} fontSize="11" fontWeight="700" fontFamily="Public Sans, sans-serif">City / County</text>
            <text x="577" y="54" textAnchor="middle" fill="var(--muted)" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">Open311 JSON</text>

            <rect
              x="522"
              y="79"
              width="110"
              height="48"
              rx="8"
              fill={isHoaActive ? "var(--hoa-bg)" : "var(--surface)"}
              stroke={isHoaActive ? "var(--hoa-fg)" : "var(--border-strong)"}
              strokeWidth={isHoaActive ? "2" : "1.2"}
            />
            <text x="577" y="100" textAnchor="middle" fill={isHoaActive ? "var(--hoa-fg)" : "var(--ink)"} fontSize="11" fontWeight="700" fontFamily="Public Sans, sans-serif">HOA Board</text>
            <text x="577" y="115" textAnchor="middle" fill="var(--muted)" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">CC&amp;R Email</text>

            <rect
              x="522"
              y="140"
              width="110"
              height="48"
              rx="8"
              fill={isDotActive ? "var(--dot-bg)" : "var(--surface)"}
              stroke={isDotActive ? "var(--dot-fg)" : "var(--border-strong)"}
              strokeWidth={isDotActive ? "2" : "1.2"}
            />
            <text x="577" y="161" textAnchor="middle" fill={isDotActive ? "var(--dot-fg)" : "var(--ink)"} fontSize="11" fontWeight="700" fontFamily="Public Sans, sans-serif">GDOT / Utility</text>
            <text x="577" y="176" textAnchor="middle" fill="var(--muted)" fontSize="9.5" fontFamily="IBM Plex Mono, monospace">Corridor Report</text>
          </g>
        </svg>
      </div>

      {/* Mobile compact vertical stepped pipeline (zero overflow) */}
      <ol className="sm:hidden grid grid-cols-2 gap-2 text-xs">
        <li className={`rounded-md border px-3 py-2 ${nodeTone(Boolean(postgisMs !== null))}`}>
          <div className="font-mono text-[10px] font-semibold text-[var(--muted)] cr-tabular">
            00 / {postgisMs !== null ? `${postgisMs}ms` : "ready"}
          </div>
          <div className="font-bold">PostGIS</div>
        </li>
        <li className={`rounded-md border px-3 py-2 ${nodeTone(Boolean(visionMs !== null))}`}>
          <div className="font-mono text-[10px] font-semibold text-[var(--muted)] cr-tabular">
            01 / {visionMs !== null ? `${visionMs}ms` : "ready"}
          </div>
          <div className="font-bold">Vision Agent</div>
        </li>
        <li
          className={`rounded-md border px-3 py-2 ${nodeTone(
            Boolean(ragMs !== null),
            triageResult?.needs_verification
          )}`}
        >
          <div className="font-mono text-[10px] font-semibold text-[var(--muted)] cr-tabular">
            02 / {ragMs !== null ? `${ragMs}ms` : "ready"}
          </div>
          <div className="font-bold">Policy RAG</div>
        </li>
        <li
          className={`rounded-md border px-3 py-2 ${nodeTone(
            Boolean(dedupeMs !== null),
            Boolean(triageResult && triageResult.duplicates.length > 0)
          )}`}
        >
          <div className="font-mono text-[10px] font-semibold text-[var(--muted)] cr-tabular">
            03 / {dedupeMs !== null ? `${dedupeMs}ms` : "ready"}
          </div>
          <div className="font-bold">50m Dedupe</div>
        </li>
      </ol>
    </div>
  );
}
