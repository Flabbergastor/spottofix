"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { IconAlert, IconCheck } from "./icons";

type FormatterKey = "open311" | "hoa" | "gdot";

const PRIORITY_LAYERS = [
  { priority: 100, label: "Vickery & Windermere HOA (Demo Zones)", type: "hoa", note: "Private gates, cul-de-sacs, mailboxes" },
  { priority: 90, label: "GDOT District 1 (GA-400 & SR-20)", type: "state_dot", note: "Highways, ramps, guardrails" },
  { priority: 70, label: "City of Cumming / ATL311", type: "city_311", note: "Municipal streets, curbs, signs" },
  { priority: 50, label: "Forsyth County Roads & Stormwater", type: "county_311", note: "Unincorporated roads, culverts" },
  { priority: 40, label: "Sawnee EMC Electric Distribution", type: "utility", note: "Poles, transformers, security lights" },
] as const;

const FORMATTER_SAMPLES: Record<
  FormatterKey,
  { tab: string; endpoint: string; codeRef: string; content: string }
> = {
  open311: {
    tab: "Open311 JSON",
    endpoint: "cityofcumming.net",
    codeRef: "CUMMING-CODE-26-42",
    content: `{
  "jurisdiction_id": "cityofcumming.net",
  "service_code": "PW-ROAD-POTHOLE",
  "lat": 34.2073,
  "long": -84.1402,
  "address_string": "215 Dahlonega St, Cumming, GA",
  "severity": "safety_hazard",
  "cited_ordinance": "CUMMING-CODE-26-42"
}`,
  },
  hoa: {
    tab: "HOA CC&R Email",
    endpoint: "management@vickery-hoa-demo.example",
    codeRef: "VICKERY-CCR-ART7-SEC4",
    content: `To: management@vickery-hoa-demo.example
Subject: [CivicRoute Urgent] Entry Gate Arm Repair (VICKERY-CCR-ART7-SEC4)

Location: Vickery Community Cul-de-Sac Entrance, Cumming, GA
Policy Basis: HOA CC&R Article VII, Section 4 (Private Access Gates & Mailboxes).`,
  },
  gdot: {
    tab: "GDOT Report",
    endpoint: "district1-maintenance@dot-ga-demo.example",
    codeRef: "OCGA-32-2-2",
    content: `{
  "agency_type": "State DOT Maintenance",
  "route_or_corridor": "GA-400 Southbound Exit 14 Ramp",
  "asset_type": "galvanized steel guardrail",
  "hazard_level": "safety_hazard",
  "cited_authority": "OCGA-32-2-2"
}`,
  },
};

const FORMATTER_KEYS: FormatterKey[] = ["open311", "hoa", "gdot"];

/**
 * Asymmetric 12-column Systems Architecture Bento Grid (7/5 then 5/7 spans)
 * inspired by @dharunkumar290/feature-bento and @kokonutd/bento-grid.
 * Displays real seeded PostGIS precedence, dedupe thresholds, review gating,
 * and interactive payload samples (zero fabricated metrics).
 */
export function RoutingBento() {
  const [formatter, setFormatter] = useState<FormatterKey>("open311");
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleTabKey = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const nextIdx =
        e.key === "ArrowRight"
          ? (idx + 1) % FORMATTER_KEYS.length
          : (idx - 1 + FORMATTER_KEYS.length) % FORMATTER_KEYS.length;
      setFormatter(FORMATTER_KEYS[nextIdx]);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const activeSample = FORMATTER_SAMPLES[formatter];

  return (
    <section
      aria-labelledby="architecture-bento-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div className="space-y-1">
          <div className="cr-index text-[var(--muted)]">
            [ 04 ] Routing Architecture
          </div>
          <h2 id="architecture-bento-heading" className="cr-h2 font-bold text-[var(--ink)]">
            Deterministic rules before LLM judgment
          </h2>
        </div>
        <span className="text-xs text-[var(--muted)]">
          Seeded inside Supabase PostGIS + pgvector
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Tile 1 (Wide 7-col): PostGIS Precedence Stack */}
        <article
          data-stagger-item=""
          data-stagger-index="0"
          className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 hover:border-[var(--border-strong)] transition-colors"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[var(--ink)]">
                PostGIS ST_Contains Precedence Stack
              </h3>
              <p className="mt-1 text-xs text-[var(--muted)]">
                When polygons overlap, lookup_jurisdictions_at_point orders containing boundaries by specificity before calling Gemini.
              </p>
            </div>
            <span className="font-mono text-[10px] font-semibold rounded border border-[var(--city-border)] bg-[var(--city-bg)] px-2 py-0.5 text-[var(--city-fg)]">
              SRID:4326
            </span>
          </div>

          <ol className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--subtle)]">
            {PRIORITY_LAYERS.map((layer) => {
              const chipTone =
                layer.type === "hoa"
                  ? "bg-[var(--hoa-bg)] text-[var(--hoa-fg)] border-[var(--hoa-border)]"
                  : layer.type === "state_dot" || layer.type === "utility"
                    ? "bg-[var(--dot-bg)] text-[var(--dot-fg)] border-[var(--dot-border)]"
                    : "bg-[var(--city-bg)] text-[var(--city-fg)] border-[var(--city-border)]";
              return (
                <li
                  key={layer.label}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold cr-tabular ${chipTone}`}
                    >
                      P{layer.priority}
                    </span>
                    <span className="font-semibold text-[var(--ink)] truncate">
                      {layer.label}
                    </span>
                  </div>
                  <span className="text-[11px] text-[var(--muted)]">{layer.note}</span>
                </li>
              );
            })}
          </ol>
        </article>

        {/* Tile 2 (Narrow 5-col): 50m Semantic Deduplication */}
        <article
          data-stagger-item=""
          data-stagger-index="1"
          className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 hover:border-[var(--border-strong)] transition-colors"
        >
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[var(--ink)]">
              50m Spatial + Semantic Dedupe
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Combines PostGIS ST_DWithin radius checks with pgvector cosine similarity so neighbor reports merge into upvotes and evidence photos.
            </p>
          </div>

          <div className="relative flex flex-col items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-5 text-center">
            <div className="relative flex h-28 w-28 items-center justify-center rounded-full border border-dashed border-[var(--brand)] bg-[var(--city-bg)]">
              <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[var(--brand)] bg-[var(--surface)]">
                <span className="font-mono text-xs font-bold text-[var(--brand)] cr-tabular">
                  50m
                </span>
              </div>
              <span
                aria-hidden="true"
                className="absolute right-3 top-4 h-2.5 w-2.5 rounded-full bg-[var(--accent)]"
              />
              <span
                aria-hidden="true"
                className="absolute left-5 bottom-5 h-2.5 w-2.5 rounded-full bg-[var(--brand)]"
              />
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2 font-mono text-[10px] font-semibold text-[var(--ink)]">
              <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5">
                ST_DWithin &lt;= 50m
              </span>
              <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5">
                Cosine &gt;= 0.78
              </span>
            </div>
          </div>
        </article>

        {/* Tile 3 (Narrow 5-col): Confidence Gate & Human Review */}
        <article
          data-stagger-item=""
          data-stagger-index="2"
          className="lg:col-span-5 flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 hover:border-[var(--border-strong)] transition-colors"
        >
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded border border-[var(--urgent-border)] bg-[var(--urgent-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--urgent-fg)]">
              <IconAlert className="w-3 h-3" />
              <span>Human-in-the-loop gate</span>
            </div>
            <h3 className="text-base font-bold text-[var(--ink)]">
              Edge-boundary verification queue
            </h3>
            <p className="text-xs text-[var(--muted)]">
              Pins within 15 meters of a competing polygon border (like the Post Rd / Vickery HOA drain preset) or scoring under 78% combined confidence pause for side-by-side owner approval.
            </p>
          </div>

          <div className="space-y-2">
            <ul className="space-y-1.5 text-xs text-[var(--ink)]">
              <li className="flex items-center gap-2">
                <IconCheck className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
                <span>Combined confidence threshold: 78%</span>
              </li>
              <li className="flex items-center gap-2">
                <IconCheck className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
                <span>Curb-edge proximity trigger: 15m</span>
              </li>
            </ul>
            <Link
              href="/activity"
              className="cr-arrow-nudge mt-2 inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--subtle)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--city-bg)] transition-colors"
            >
              <span>Open boundary review queue</span>
            </Link>
          </div>
        </article>

        {/* Tile 4 (Wide 7-col): Interactive Payload Format Inspector */}
        <article
          data-stagger-item=""
          data-stagger-index="3"
          className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3.5 hover:border-[var(--border-strong)] transition-colors min-w-0"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-[var(--ink)]">
                Three destination-specific dispatch payloads
              </h3>
              <p className="text-xs text-[var(--muted)]">
                Sample schema outputs formatted per owning jurisdiction.
              </p>
            </div>
            <div
              role="tablist"
              aria-label="Sample payload formatters"
              className="inline-flex rounded-md border border-[var(--border)] bg-[var(--subtle)] p-0.5 gap-0.5"
            >
              {FORMATTER_KEYS.map((key, idx) => {
                const selected = formatter === key;
                return (
                  <button
                    key={key}
                    ref={(el) => {
                      tabRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    tabIndex={selected ? 0 : -1}
                    aria-selected={selected}
                    onClick={() => setFormatter(key)}
                    onKeyDown={(e) => handleTabKey(e, idx)}
                    className={`min-h-[32px] rounded px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      selected
                        ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                        : "text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {FORMATTER_SAMPLES[key].tab}
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="tabpanel"
            className="rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-3.5 space-y-2 min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-[var(--muted)]">
              <span className="font-semibold text-[var(--brand)]">
                {activeSample.codeRef}
              </span>
              <span className="truncate">{activeSample.endpoint}</span>
            </div>
            <pre className="overflow-x-auto text-xs font-mono text-[var(--ink)] whitespace-pre-wrap break-words leading-relaxed">
              {activeSample.content}
            </pre>
          </div>
        </article>
      </div>
    </section>
  );
}
