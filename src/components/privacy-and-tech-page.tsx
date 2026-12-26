"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { SPRING_LAYOUT } from "@/lib/ease";
import type { HealthStatus } from "@/lib/types";
import { IconAlert, IconCheck } from "./icons";

type HubTab = "privacy" | "technical";

const PIPELINE_STAGES = [
  {
    step: "1",
    name: "Spatial boundary check",
    detail:
      "Checks the submitted pin against live US Census TIGERweb city and county limits, OpenStreetMap neighborhood and highway borders, and PostGIS polygons before calling any AI model. Precedence runs from most specific to broadest area.",
  },
  {
    step: "2",
    name: "Image inspection",
    detail:
      "Reviews the resized photo and optional resident note to classify the issue category, asset type, severity, hazard clues, and bounding box.",
  },
  {
    step: "3",
    name: "Policy lookup & duplicate check",
    detail:
      "Searches local municipal codes, state highway statutes, utility tariffs, and HOA rules via vector similarity, while checking open reports within 50 meters so neighbors can confirm duplicates.",
  },
  {
    step: "4",
    name: "Report formatting & review gate",
    detail:
      "Formats the outgoing report for the owning office (Open311 JSON, HOA email draft, or highway/utility report). Pins within 15 meters of a competing border or below 78% confidence pause for boundary review.",
  },
] as const;

export function PrivacyAndTechPage() {
  const [activeTab, setActiveTab] = useState<HubTab>("privacy");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const privacyTabRef = useRef<HTMLButtonElement | null>(null);
  const techTabRef = useRef<HTMLButtonElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    const syncFromUrl = () => {
      const param = new URLSearchParams(window.location.search).get("tab");
      setActiveTab(param === "technical" ? "technical" : "privacy");
    };
    syncFromUrl();
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const selectTab = (next: HubTab) => {
    setActiveTab(next);
    const url = new URL(window.location.href);
    if (next === "technical") {
      url.searchParams.set("tab", "technical");
    } else {
      url.searchParams.delete("tab");
    }
    window.history.replaceState({}, "", url.pathname + url.search);
  };

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: HealthStatus | null) => {
        if (active && data) setHealth(data);
      })
      .catch(() => {
        // Leave null if unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleTabKeyDown = (e: React.KeyboardEvent, current: HubTab) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next: HubTab = current === "privacy" ? "technical" : "privacy";
      selectTab(next);
      (next === "privacy" ? privacyTabRef.current : techTabRef.current)?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      selectTab("privacy");
      privacyTabRef.current?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      selectTab("technical");
      techTabRef.current?.focus();
    }
  };

  return (
    <>
      <section className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
            Privacy &amp; how CivicRoute works
          </h1>
          <p className="max-w-2xl text-sm text-[var(--muted)]">
            See what CivicRoute collects, what stays on your device, and switch to Technical
            details to inspect how routing runs.
          </p>
        </div>

        <Link
          href="/report"
          className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors shrink-0"
        >
          Back to report form
        </Link>
      </section>

      {/* Accessible WAI-ARIA Tab Switcher */}
      <div
        role="tablist"
        aria-label="Privacy and technical details"
        className="inline-flex w-full sm:w-auto rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-1 gap-1"
      >
        <button
          ref={privacyTabRef}
          id="tab-privacy"
          type="button"
          role="tab"
          tabIndex={activeTab === "privacy" ? 0 : -1}
          aria-selected={activeTab === "privacy"}
          aria-controls="panel-privacy"
          onClick={() => selectTab("privacy")}
          onKeyDown={(e) => handleTabKeyDown(e, "privacy")}
          className={`relative flex-1 sm:flex-none min-h-[44px] rounded-md px-4 text-sm font-semibold transition-colors ${
            activeTab === "privacy"
              ? "text-[var(--brand-fg)]"
              : "text-[var(--muted)] hover:text-[var(--ink)]"
          }`}
        >
          {activeTab === "privacy" && (
            <motion.span
              layoutId="privacy-tab-pill"
              transition={reduceMotion ? { duration: 0 } : SPRING_LAYOUT}
              aria-hidden="true"
              className="absolute inset-0 rounded-md bg-[var(--brand)]"
            />
          )}
          <span className="relative z-10">Privacy policy</span>
        </button>
        <button
          ref={techTabRef}
          id="tab-technical"
          type="button"
          role="tab"
          tabIndex={activeTab === "technical" ? 0 : -1}
          aria-selected={activeTab === "technical"}
          aria-controls="panel-technical"
          onClick={() => selectTab("technical")}
          onKeyDown={(e) => handleTabKeyDown(e, "technical")}
          className={`relative flex-1 sm:flex-none min-h-[44px] rounded-md px-4 text-sm font-semibold transition-colors ${
            activeTab === "technical"
              ? "text-[var(--brand-fg)]"
              : "text-[var(--muted)] hover:text-[var(--ink)]"
          }`}
        >
          {activeTab === "technical" && (
            <motion.span
              layoutId="privacy-tab-pill"
              transition={reduceMotion ? { duration: 0 } : SPRING_LAYOUT}
              aria-hidden="true"
              className="absolute inset-0 rounded-md bg-[var(--brand)]"
            />
          )}
          <span className="relative z-10">Technical details</span>
        </button>
      </div>

      {activeTab === "privacy" ? (
        <div
          id="panel-privacy"
          role="tabpanel"
          aria-labelledby="tab-privacy"
          className="cr-preview-enter space-y-5"
        >
          <div className="cr-grid-even">
            <article
              data-stagger-item=""
              data-stagger-index="0"
              className="cr-lift rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 hover:border-[var(--border-strong)]"
            >
              <h2 className="text-base font-bold text-[var(--ink)]">
                1. What you share when reporting
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                You choose what to submit: a photo of the issue (resized inside your browser
                before upload), an optional written or voice-dictated description, and a
                street address or map pin. CivicRoute does not require an account, login,
                email address, or phone number.
              </p>
            </article>

            <article
              data-stagger-item=""
              data-stagger-index="1"
              className="cr-lift rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 hover:border-[var(--border-strong)]"
            >
              <h2 className="text-base font-bold text-[var(--ink)]">
                2. How location and photos are used
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                Your selected pin is checked against public boundary maps across all 50 US
                states (US Census city and county limits, state highways, utility
                territories, and OpenStreetMap neighborhood borders). Your photo and note are
                reviewed to identify the issue type, priority, and responsible office.
              </p>
            </article>

            <article
              data-stagger-item=""
              data-stagger-index="2"
              className="cr-lift rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 hover:border-[var(--border-strong)]"
            >
              <h2 className="text-base font-bold text-[var(--ink)]">
                3. Duplicate prevention
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                New reports are compared with nearby open issues within 50 meters so neighbors
                can confirm an existing report with a photo instead of creating duplicate
                entries for the same hazard.
              </p>
            </article>

            <article
              data-stagger-item=""
              data-stagger-index="3"
              className="cr-lift rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-2 hover:border-[var(--border-strong)]"
            >
              <h2 className="text-base font-bold text-[var(--ink)]">
                4. What stays in your browser
              </h2>
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                Draft descriptions and coordinates stay in session storage until your tab
                closes. Your light or dark theme choice and last five address searches stay
                in local browser storage, and you can clear recent searches at any time from
                the report form.
              </p>
            </article>
          </div>

          <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--ink)]">
              5. Public map visibility &amp; third-party services
            </h2>
            <ul className="space-y-2 text-sm text-[var(--muted)] leading-relaxed list-disc pl-5">
              <li>
                Submitted issue photos, descriptions, assigned offices, and approximate
                locations appear on the public neighborhood map without personal reporter
                identifiers. Please avoid uploading license plates, faces, or private
                documents.
              </li>
              <li>
                Service providers used by CivicRoute include Supabase (database storage),
                Google Gemini API and Vercel AI Gateway (image and text classification),
                OpenStreetMap / Nominatim (map tiles and address lookup), and optional Brevo
                email delivery when configured.
              </li>
              <li>
                Example neighborhood HOA boundaries and sample photos are demonstration
                records. Live test emails go only to the configured test inbox rather than
                directly to municipal offices.
              </li>
            </ul>
          </article>

          <article className="rounded-xl border border-[var(--border)] bg-[var(--subtle)] p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-sm font-bold text-[var(--ink)]">
                Want to inspect the architecture and system status?
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Read the spatial boundary rules, routing steps, and live service checks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => selectTab("technical")}
              className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
            >
              Open technical details
            </button>
          </article>
        </div>
      ) : (
        <div
          id="panel-technical"
          role="tabpanel"
          aria-labelledby="tab-technical"
          className="cr-preview-enter space-y-6"
        >
          {/* Plain structured system status list */}
          <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            <div className="border-b border-[var(--border)] px-5 py-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[var(--ink)]">System status</h2>
              {health && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
                  {health.setupNotes.length > 0 ? (
                    <IconAlert className="w-3.5 h-3.5 text-[var(--urgent-fg)] shrink-0" />
                  ) : (
                    <IconCheck className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
                  )}
                  <span>
                    {health.setupNotes.length > 0
                      ? "Configuration pending"
                      : "All services connected"}
                  </span>
                </span>
              )}
            </div>

            {health ? (
              <dl className="divide-y divide-[var(--border)] text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 px-5 py-3.5">
                  <dt className="font-semibold text-[var(--ink)]">
                    Database
                  </dt>
                  <dd className="sm:col-span-2 text-[var(--muted)]">
                    {health.supabaseConfigured
                      ? "Connected (Supabase Postgres)"
                      : "Missing environment configuration"}
                  </dd>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 px-5 py-3.5">
                  <dt className="font-semibold text-[var(--ink)]">
                    Spatial boundaries
                  </dt>
                  <dd className="sm:col-span-2 text-[var(--muted)] cr-tabular">
                    {health.postgisReady
                      ? `PostGIS active (${health.boundaryCount} polygons loaded)`
                      : "Not migrated"}
                  </dd>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 px-5 py-3.5">
                  <dt className="font-semibold text-[var(--ink)]">
                    AI routing
                  </dt>
                  <dd className="sm:col-span-2 text-[var(--muted)]">
                    {health.aiGatewayConfigured && health.geminiConfigured
                      ? "Vercel AI Gateway (primary) with direct Gemini fallback"
                      : health.geminiConfigured
                        ? "Direct Gemini API configured"
                        : "Missing GEMINI_API_KEY"}
                  </dd>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 px-5 py-3.5">
                  <dt className="font-semibold text-[var(--ink)]">
                    Policy search &amp; email
                  </dt>
                  <dd className="sm:col-span-2 text-[var(--muted)] cr-tabular">
                    {health.policyCount} embedded clauses (pgvector, 768 dims) ·{" "}
                    {health.brevoConfigured
                      ? "Brevo test email live"
                      : health.brevoKeyPresent
                        ? "Brevo key loaded (no test inbox set)"
                        : health.resendConfigured
                          ? "Resend live"
                          : "Simulated outbox"}
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="px-5 py-4 text-sm text-[var(--muted)]">
                Checking service status...
              </p>
            )}

            {health && health.setupNotes.length > 0 && (
              <div className="border-t border-[var(--border)] bg-[var(--urgent-bg)] px-5 py-3.5 text-xs text-[var(--urgent-fg)] space-y-1">
                <div className="font-semibold">Setup notes</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {health.setupNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </div>
            )}
          </article>

          {/* #50 Visual 4-stage pipeline flow with animated dashed SVG arrows */}
          <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[var(--ink)]">Routing pipeline flow</h2>
              <p className="text-xs text-[var(--muted)]">
                Deterministic spatial rules always execute before model judgment.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-center gap-2.5">
              {[
                { label: "PostGIS", sub: "Boundary & border dist." },
                { label: "Vision", sub: "Defect & hazard cues" },
                { label: "pgvector RAG", sub: "Ordinance & CC&Rs" },
                { label: "Semantic Dedup", sub: "50m + cosine match" },
              ].map((node, idx) => (
                <div key={node.label} className="contents">
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-center transition-colors duration-[160ms] hover:border-[1.5px] hover:border-[var(--brand)]">
                    <div className="font-mono text-xs font-bold text-[var(--ink)]">{node.label}</div>
                    <div className="mt-0.5 text-[11px] text-[var(--muted)]">{node.sub}</div>
                  </div>
                  {idx < 3 && (
                    <svg
                      width="28"
                      height="16"
                      viewBox="0 0 28 16"
                      fill="none"
                      aria-hidden="true"
                      className="hidden sm:block shrink-0 text-[var(--brand)]"
                    >
                      <line
                        x1="1"
                        y1="8"
                        x2="23"
                        y2="8"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeDasharray="4 4"
                        className="cr-pipe-arrow-flow"
                      />
                      <path
                        d="M19 4L25 8L19 12"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </div>
              ))}
            </div>
          </article>

          {/* Clean 4-stage pipeline documentation table */}
          <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
            <div className="border-b border-[var(--border)] px-5 py-4">
              <h2 className="text-base font-bold text-[var(--ink)]">How routing runs</h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Deterministic spatial rules always execute before model judgment.
              </p>
            </div>
            <ol className="divide-y divide-[var(--border)]">
              {PIPELINE_STAGES.map((stage, idx) => (
                <li
                  key={stage.step}
                  data-stagger-item=""
                  data-stagger-index={String(idx)}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 px-5 py-4 text-sm transition-colors hover:bg-[var(--subtle)]"
                >
                  <div className="sm:col-span-4 font-semibold text-[var(--ink)]">
                    {stage.step}. {stage.name}
                  </div>
                  <p className="sm:col-span-8 text-[var(--muted)] leading-relaxed">
                    {stage.detail}
                  </p>
                </li>
              ))}
            </ol>
          </article>

          {/* Concise routing parameters */}
          <article className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-sm">
            <h2 className="text-base font-bold text-[var(--ink)]">
              Boundary precedence &amp; safety thresholds
            </h2>
            <ul className="space-y-2 text-[var(--muted)] list-disc pl-5 leading-relaxed">
              <li>
                <strong className="text-[var(--ink)]">Overlap priority:</strong> HOA example
                areas (P100), Georgia DOT corridors (P90), City of Cumming / ATL311 (P70),
                Forsyth County (P50), and electric utility service areas (P40).
              </li>
              <li>
                <strong className="text-[var(--ink)]">Duplicate matching:</strong> Open
                reports within 50 meters with vector cosine similarity of 0.78 or higher
                prompt the resident to merge evidence and confirm instead of filing a
                duplicate.
              </li>
              <li>
                <strong className="text-[var(--ink)]">Human boundary review:</strong> Pins
                within 15 meters of a competing polygon edge or scoring under 78% combined
                confidence are held in the Activity review tab with side-by-side owners.
              </li>
            </ul>
          </article>
        </div>
      )}
    </>
  );
}
