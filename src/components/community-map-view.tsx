"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EASE_SMOOTH, SPRING_LAYOUT } from "@/lib/ease";
import { buildGoogleMapsDirectionsUrl } from "@/lib/field-storage";
import {
  CONFIRMATION_THRESHOLD,
  estimateRepairCostRange,
  formatChannelLabel,
  formatEntityTypeLabel,
  MAX_VISIBLE_RADIUS_MILES,
  type HoaEmailPayload,
  type TicketRecord,
} from "@/lib/types";
import {
  DEFAULT_USER_LOCATION,
  loadUserLocation,
  saveUserLocation,
  type UserLocationState,
} from "@/lib/user-location";
import {
  EntityBadge,
  RedactedBadge,
  SeverityBadge,
  StatusBadge,
  VerifiedBadge,
} from "./badges";
import {
  ExecutionTimeline,
  traceToTimelineItems,
} from "./execution-timeline";
import { SlowLoadArcade } from "./slow-load-arcade";
import {
  IconAlert,
  IconCheck,
  IconClose,
  IconDirections,
  IconLayers,
  IconPin,
  IconSearch,
  IconUpvote,
} from "./icons";
import { BeforeAfterSlider } from "./before-after-slider";
import { ActionSwapBlur } from "./motion/action-swap-blur";
import { AnimatedCountUp, OdometerNumber } from "./motion/odometer-number";
import { TextShimmer } from "./motion/text-shimmer";
import type {
  BoundaryFeatureCollection,
  MapViewportBounds,
} from "./leaflet-map";

const LeafletMap = dynamic(() => import("./leaflet-map"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[420px] lg:h-[620px] w-full items-center justify-center rounded-md border border-[var(--border)] bg-[var(--subtle)] text-sm text-[var(--muted)]">
      Loading OpenStreetMap view...
    </div>
  ),
});

export function CommunityMapView() {
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [boundaries, setBoundaries] = useState<BoundaryFeatureCollection | null>(null);
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [entityFilter, setEntityFilter] = useState("all");
  const [portalMounted, setPortalMounted] = useState(false);
  const [hoveredTicketId, setHoveredTicketId] = useState<string | null>(null);
  const [flashedTicketId, setFlashedTicketId] = useState<string | null>(null);
  const [sheenTicketId, setSheenTicketId] = useState<string | null>(null);
  const [activeCorridor, setActiveCorridor] = useState<string | null>(null);
  const [pageDir, setPageDir] = useState<1 | -1>(1);
  const [csvExported, setCsvExported] = useState(false);
  const [drawerHasMore, setDrawerHasMore] = useState(false);
  const drawerBodyRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());

  useEffect(() => {
    setPortalMounted(true);
  }, []);
  const [severityFilter, setSeverityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [userLocation, setUserLocation] = useState<UserLocationState>(DEFAULT_USER_LOCATION);
  const [locationLoaded, setLocationLoaded] = useState(false);
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [confirmNotice, setConfirmNotice] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"map" | "list">("map");
  const [opsMode, setOpsMode] = useState(false);
  const [drawerPayloadTab, setDrawerPayloadTab] = useState<"summary" | "json">("summary");
  const reduceMotion = useReducedMotion();

  const [loading, setLoading] = useState(true);
  const [loadingBorders, setLoadingBorders] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upvotingId, setUpvotingId] = useState<string | null>(null);
  const [confirmedIds, setConfirmedIds] = useState<Set<string>>(() => new Set());
  const [selectedTicket, setSelectedTicket] = useState<TicketRecord | null>(null);
  const [mapCenter, setMapCenter] = useState<[number, number]>([34.198, -84.165]);
  const [mapZoom, setMapZoom] = useState(12);
  const [locationQuery, setLocationQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<{ displayName: string; lat: number; lng: number }>
  >([]);
  const [searching, setSearching] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);
  const boundsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const saved = loadUserLocation();
    setUserLocation(saved);
    setMapCenter([saved.lat, saved.lng]);
    setLocationLoaded(true);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const nextQ = searchQuery.trim();
      setDebouncedSearch((prev) => {
        if (prev !== nextQ) setPage(1);
        return nextQ;
      });
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const loadData = useCallback(async () => {
    if (!locationLoaded) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set("lat", userLocation.lat.toFixed(5));
    params.set("lng", userLocation.lng.toFixed(5));
    params.set("page", String(page));
    params.set("page_size", "10");
    if (entityFilter !== "all") params.set("entity_type", entityFilter);
    if (severityFilter !== "all") params.set("severity", severityFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (debouncedSearch) params.set("q", debouncedSearch);

    try {
      const ticketsRes = await fetch(`/api/tickets?${params.toString()}`);
      const ticketsJson = await ticketsRes.json();
      if (!ticketsRes.ok) {
        throw new Error(ticketsJson.error || "Could not load neighborhood reports.");
      }
      const rows = (ticketsJson.tickets ?? []) as TicketRecord[];
      setTickets(rows);
      setConfirmedIds((prev) => {
        const next = new Set(prev);
        for (const r of rows) {
          if (r.confirmed_by_me) next.add(r.id);
        }
        if (Array.isArray(ticketsJson.confirmedTicketIds)) {
          for (const cid of ticketsJson.confirmedTicketIds as string[]) {
            next.add(cid);
          }
        }
        return next;
      });
      if (ticketsJson.pagination) {
        const serverPage = Number(ticketsJson.pagination.page ?? page);
        setTotalCount(Number(ticketsJson.pagination.totalCount ?? 0));
        setTotalPages(Math.max(1, Number(ticketsJson.pagination.totalPages ?? 1)));
        if (Number.isFinite(serverPage) && serverPage >= 1 && serverPage !== page) {
          setPage(serverPage);
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load neighborhood reports."
      );
    } finally {
      setLoading(false);
    }
  }, [locationLoaded, userLocation.lat, userLocation.lng, page, entityFilter, severityFilter, statusFilter, debouncedSearch]);

  const handleViewportChange = useCallback(async (bounds: MapViewportBounds) => {
    if (boundsAbortRef.current) {
      boundsAbortRef.current.abort();
    }
    const controller = new AbortController();
    boundsAbortRef.current = controller;
    setLoadingBorders(true);
    try {
      const qs = new URLSearchParams({
        west: bounds.west.toFixed(4),
        south: bounds.south.toFixed(4),
        east: bounds.east.toFixed(4),
        north: bounds.north.toFixed(4),
        zoom: String(bounds.zoom),
      });
      const res = await fetch(`/api/boundaries?${qs.toString()}`, {
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as BoundaryFeatureCollection;
        if (json?.features) {
          setBoundaries(json);
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== "AbortError") {
        // Keep existing borders visible if a background pan fails
      }
    } finally {
      if (boundsAbortRef.current === controller) {
        setLoadingBorders(false);
      }
    }
  }, []);

  const handleLocationSearch = async () => {
    if (!locationQuery.trim()) return;
    setSearching(true);
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(locationQuery)}`);
      if (res.ok) {
        const data = (await res.json()) as {
          results: Array<{ displayName: string; lat: number; lng: number }>;
        };
        setSearchResults(data.results || []);
      }
    } finally {
      setSearching(false);
    }
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError("Location access is unavailable in this browser. Search a US city or ZIP instead.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: UserLocationState = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: "Current GPS location",
        };
        setUserLocation(next);
        saveUserLocation(next);
        setPage(1);
        setMapCenter([next.lat, next.lng]);
        setMapZoom(12);
        setSearchResults([]);
      },
      () => {
        setError("Location access was blocked. Search a US city or ZIP instead.");
      }
    );
  };

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Escape closes detail drawer and restores focus
  useEffect(() => {
    if (!selectedTicket) return;
    closeBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedTicket(null);
        lastTriggerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedTicket]);

  useEffect(() => {
    if (tickets.length === 0) return;
    const code = new URLSearchParams(window.location.search).get("ticket");
    if (!code) return;
    const match = tickets.find(
      (t) => t.ticket_code.toLowerCase() === code.toLowerCase()
    );
    if (match) {
      setSelectedTicket(match);
      setMapCenter([match.lat, match.lng]);
      setMapZoom(14);
    }
  }, [tickets]);

  const openDrawer = (ticket: TicketRecord, triggerEl?: HTMLElement | null) => {
    if (triggerEl) lastTriggerRef.current = triggerEl;
    setSelectedTicket(ticket);
  };

  const handlePinClick = (ticket: TicketRecord) => {
    const cardEl = cardRefs.current.get(ticket.id);
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      setFlashedTicketId(ticket.id);
      window.setTimeout(() => setFlashedTicketId((cur) => (cur === ticket.id ? null : cur)), 950);
    }
    openDrawer(ticket);
  };

  const handleCorridorZoom = (area: string) => {
    setActiveCorridor((cur) => (cur === area ? null : area));
    const hits = tickets.filter((t) => t.address.includes(area));
    if (hits.length > 0) {
      setMapCenter([hits[0].lat, hits[0].lng]);
      setMapZoom(14);
    }
  };

  const handleBundleWorkOrder = (area: string) => {
    const seeds = tickets.filter((t) => t.status !== "resolved" && t.address.includes(area));
    const anchor = seeds[0];
    if (!anchor) return;
    const distMiles = (a: TicketRecord, b: TicketRecord) => {
      const dLat = ((b.lat - a.lat) * Math.PI) / 180;
      const dLng = ((b.lng - a.lng) * Math.PI) / 180;
      const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((a.lat * Math.PI) / 180) *
          Math.cos((b.lat * Math.PI) / 180) *
          Math.sin(dLng / 2) ** 2;
      return 3958.7613 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    };
    const nearby = tickets
      .filter((t) => t.status !== "resolved" && distMiles(anchor, t) <= 0.5)
      .sort((a, b) => distMiles(anchor, a) - distMiles(anchor, b));
    let totalMin = 0;
    let totalMax = 0;
    const rows = [
      ["Stop", "Code", "Title", "Address", "Office", "Priority", "Est. Min", "Est. Max"],
      ...nearby.map((t, idx) => {
        const est = estimateRepairCostRange(t.defect_category, t.severity);
        totalMin += est.min;
        totalMax += est.max;
        return [
          String(idx + 1),
          t.ticket_code,
          t.title,
          t.address,
          t.routed_entity_name,
          t.severity,
          String(est.min),
          String(est.max),
        ];
      }),
      ["TOTAL", "", `${nearby.length} stops (<0.5 mi)`, area, "", "", String(totalMin), String(totalMax)],
    ];
    const csv = rows
      .map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `civicroute-workorder-${area.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setConfirmNotice(
      `Exported ${nearby.length}-stop crew work order for ${area} ($${totalMin.toLocaleString()}–$${totalMax.toLocaleString()} est.).`
    );
  };

  const handleUpvote = async (ticketId: string) => {
    if (confirmedIds.has(ticketId)) return;
    setUpvotingId(ticketId);
    setConfirmNotice(null);
    try {
      const res = await fetch(`/api/tickets/${ticketId}/upvote`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        ticket?: TicketRecord;
        alreadyConfirmed?: boolean;
        autoDispatched?: boolean;
        confirmationThreshold?: number;
        error?: string;
      };
      if (res.status === 409 || data.alreadyConfirmed) {
        setConfirmedIds((prev) => new Set(prev).add(ticketId));
        setConfirmNotice(
          data.error || "You have already confirmed this report."
        );
        if (data.ticket) {
          const tData = data.ticket;
          setTickets((prev) =>
            prev.map((t) =>
              t.id === ticketId
                ? { ...t, upvotes: tData.upvotes, confirmed_by_me: true }
                : t
            )
          );
          setSelectedTicket((prev) =>
            prev && prev.id === ticketId
              ? { ...prev, upvotes: tData.upvotes, confirmed_by_me: true }
              : prev
          );
        }
        return;
      }
      if (!res.ok || !data.ticket) return;
      const updated = data.ticket;
      setSheenTicketId(ticketId);
      window.setTimeout(() => setSheenTicketId((cur) => (cur === ticketId ? null : cur)), 600);
      setConfirmedIds((prev) => new Set(prev).add(ticketId));
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticketId
            ? {
                ...t,
                upvotes: updated.upvotes,
                status: updated.status,
                severity: updated.severity,
                updated_by: updated.updated_by,
                confirmed_by_me: true,
              }
            : t
        )
      );
      setSelectedTicket((prev) =>
        prev && prev.id === ticketId
          ? {
              ...prev,
              upvotes: updated.upvotes,
              status: updated.status,
              severity: updated.severity,
              updated_by: updated.updated_by,
              confirmed_by_me: true,
            }
          : prev
      );
      if (data.autoDispatched) {
        setConfirmNotice(
          `Threshold reached (${updated.upvotes}/${data.confirmationThreshold || CONFIRMATION_THRESHOLD})! ${updated.ticket_code} was automatically sent to ${updated.routed_entity_name}.`
        );
      } else {
        setConfirmNotice(
          `Confirmed ${updated.ticket_code} (${updated.upvotes}/${data.confirmationThreshold || CONFIRMATION_THRESHOLD} confirmations).`
        );
      }
    } finally {
      setUpvotingId(null);
    }
  };

  const mapTabRef = useRef<HTMLButtonElement | null>(null);
  const listTabRef = useRef<HTMLButtonElement | null>(null);

  const opsStats = useMemo(() => {
    const open = tickets.filter((t) => t.status !== "resolved");
    const overdue = open.filter(
      (t) => Date.now() - new Date(t.created_at).getTime() > 72 * 3600_000
    );
    const review = tickets.filter((t) => t.status === "needs_verification");
    let minCost = 0;
    let maxCost = 0;
    const byOwner = new Map<string, number>();
    const byCorridor = new Map<string, number>();

    for (const t of open) {
      const est = estimateRepairCostRange(t.defect_category, t.severity);
      minCost += est.min;
      maxCost += est.max;
      byOwner.set(t.routed_entity_type, (byOwner.get(t.routed_entity_type) ?? 0) + 1);
      const area = t.address.split(",")[0].trim();
      byCorridor.set(area, (byCorridor.get(area) ?? 0) + t.upvotes);
    }

    const hotspots = Array.from(byCorridor.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    return {
      openCount: open.length,
      overdueCount: overdue.length,
      reviewCount: review.length,
      minCost,
      maxCost,
      ownerBreakdown: Array.from(byOwner.entries()).sort((a, b) => b[1] - a[1]),
      hotspots,
    };
  }, [tickets]);

  const handleExportCsv = () => {
    const header = [
      "Ticket Code",
      "Status",
      "Severity",
      "Title",
      "Owner",
      "Address",
      "Confirmations",
      "Est Min ($)",
      "Est Max ($)",
      "Created At",
    ];
    const rows = tickets.map((t) => {
      const est = estimateRepairCostRange(t.defect_category, t.severity);
      return [
        t.ticket_code,
        t.status,
        t.severity,
        `"${t.title.replace(/"/g, '""')}"`,
        `"${t.routed_entity_name.replace(/"/g, '""')}"`,
        `"${t.address.replace(/"/g, '""')}"`,
        t.upvotes,
        est.min,
        est.max,
        t.created_at,
      ].join(",");
    });
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `civicroute-city-ops-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleMobileTabKey = (e: React.KeyboardEvent, current: "map" | "list") => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const next = current === "map" ? "list" : "map";
      setMobileView(next);
      (next === "map" ? mapTabRef.current : listTabRef.current)?.focus();
    }
  };

  return (
    <>
      <section className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
            Neighborhood map
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Search any US city or neighborhood to view city limits, county lines, highways, and local HOA borders.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            role="tablist"
            aria-label="Map display mode"
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                setOpsMode((prev) => !prev);
              }
            }}
            className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!opsMode}
              onClick={() => setOpsMode(false)}
              className={`relative min-h-[36px] rounded-md px-3 text-xs font-semibold transition-colors ${
                !opsMode ? "text-[var(--brand-fg)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {!opsMode && (
                <motion.span
                  layoutId="map-ops-pill"
                  transition={reduceMotion ? { duration: 0 } : SPRING_LAYOUT}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md bg-[var(--brand)]"
                />
              )}
              <span className="relative z-10">Public Map</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={opsMode}
              onClick={() => setOpsMode(true)}
              className={`relative min-h-[36px] rounded-md px-3 text-xs font-semibold transition-colors ${
                opsMode ? "text-[var(--brand-fg)]" : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {opsMode && (
                <motion.span
                  layoutId="map-ops-pill"
                  transition={reduceMotion ? { duration: 0 } : SPRING_LAYOUT}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md bg-[var(--brand)]"
                />
              )}
              <span className="relative z-10">City Ops Mode</span>
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowBoundaries((v) => !v)}
            aria-pressed={showBoundaries}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors shrink-0"
          >
            <IconLayers className="w-4 h-4" />
            <span>{showBoundaries ? "Hide service areas" : "Show service areas"}</span>
          </button>
        </div>
      </section>

      {opsMode && (
        <section
          aria-label="City Operations Dashboard"
          className="cr-preview-enter rounded-xl border border-[var(--brand)] bg-[var(--surface)] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--ink)]">
                City &amp; HOA Operations Snapshot
              </h2>
              <p className="text-xs text-[var(--muted)]">
                Live breakdown across open reports, overdue SLAs, and estimated repair backlog.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                handleExportCsv();
                setCsvExported(true);
                window.setTimeout(() => setCsvExported(false), 1200);
              }}
              className="cr-lift inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
            >
              {csvExported ? (
                <>
                  <IconCheck className="w-3.5 h-3.5 cr-badge-pop" />
                  <span>CSV exported</span>
                </>
              ) : (
                <>
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 3v12" />
                    <path d="m7 10 5 5 5-5" />
                    <path d="M5 21h14" />
                  </svg>
                  <span>Export Council / HOA CSV</span>
                </>
              )}
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
              <div className="text-[11px] font-semibold text-[var(--muted)]">Open reports</div>
              <div className="mt-1 text-2xl font-bold text-[var(--ink)] cr-tabular">
                <AnimatedCountUp value={opsStats.openCount} />
              </div>
            </div>
            <div className="rounded-lg border border-[var(--urgent-border)] bg-[var(--urgent-bg)] p-3.5">
              <div className="text-[11px] font-semibold text-[var(--urgent-fg)]">
                Overdue SLA (&gt;72h)
              </div>
              <div className="mt-1 text-2xl font-bold text-[var(--urgent-fg)] cr-tabular">
                <AnimatedCountUp value={opsStats.overdueCount} />
              </div>
            </div>
            <div className="rounded-lg border border-[var(--hazard-border)] bg-[var(--hazard-bg)] p-3.5">
              <div className="text-[11px] font-semibold text-[var(--hazard-fg)]">
                Boundary review
              </div>
              <div className="mt-1 text-2xl font-bold text-[var(--hazard-fg)] cr-tabular">
                <AnimatedCountUp value={opsStats.reviewCount} />
              </div>
            </div>
            <div className="rounded-lg border border-[var(--city-border)] bg-[var(--city-bg)] p-3.5">
              <div className="text-[11px] font-semibold text-[var(--city-fg)]">
                Est. open backlog
              </div>
              <div className="mt-1 text-base sm:text-lg font-bold text-[var(--city-fg)] cr-tabular">
                <AnimatedCountUp value={opsStats.minCost} prefix="$" /> -{" "}
                <AnimatedCountUp value={opsStats.maxCost} prefix="$" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <h3 className="font-semibold text-[var(--ink)]">Open reports by office</h3>
              <div className="space-y-1.5">
                {opsStats.ownerBreakdown.map(([ownerType, count], idx) => {
                  const pct =
                    opsStats.openCount > 0 ? Math.round((count / opsStats.openCount) * 100) : 0;
                  return (
                    <div key={ownerType} className="space-y-0.5">
                      <div className="flex justify-between">
                        <span className="font-medium text-[var(--ink)]">
                          {formatEntityTypeLabel(ownerType)}
                        </span>
                        <span className="font-mono text-[var(--muted)] cr-tabular">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--subtle)] overflow-hidden">
                        <motion.div
                          initial={reduceMotion ? { scaleX: 1 } : { scaleX: 0 }}
                          animate={{ scaleX: 1 }}
                          transition={
                            reduceMotion
                              ? { duration: 0 }
                              : { duration: 0.42, delay: idx * 0.055, ease: EASE_SMOOTH }
                          }
                          className="h-full origin-left rounded-full bg-[var(--brand)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="font-semibold text-[var(--ink)]">
                Top corridor hotspots (click to zoom)
              </h3>
              {opsStats.hotspots.length === 0 ? (
                <p className="text-[var(--muted)]">No open hotspots in this area.</p>
              ) : (
                <ul className="space-y-1.5">
                  {opsStats.hotspots.map(([area, votes]) => {
                    const isFocused = activeCorridor === area;
                    return (
                      <li key={area} className="space-y-1">
                        <button
                          type="button"
                          aria-pressed={isFocused}
                          onClick={() => handleCorridorZoom(area)}
                          onMouseEnter={() => {
                            const hit = tickets.find((t) => t.address.includes(area));
                            if (hit) setHoveredTicketId(hit.id);
                          }}
                          onMouseLeave={() => setHoveredTicketId(null)}
                          className={`cr-corridor-row flex w-full items-center justify-between rounded border px-3 py-1.5 pl-3.5 text-left transition-colors ${
                            isFocused
                              ? "border-[var(--brand)] bg-[var(--city-bg)] text-[var(--city-fg)]"
                              : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)] hover:border-[var(--brand)]"
                          }`}
                        >
                          <span className="truncate">{area}</span>
                          <span className="font-mono font-semibold text-[var(--accent)] shrink-0 ml-2">
                            {votes} confirmation{votes === 1 ? "" : "s"}
                          </span>
                        </button>
                        {isFocused && (
                          <button
                            type="button"
                            onClick={() => handleBundleWorkOrder(area)}
                            className="inline-flex min-h-[34px] items-center rounded-md bg-[var(--brand)] px-3 text-[11px] font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
                          >
                            Bundle nearby open tickets (&lt; 0.5 mi)
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {/* US Location Search */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex flex-1 gap-2 min-w-0">
            <label htmlFor="map-us-search" className="sr-only">
              Search any US city, neighborhood, or ZIP code
            </label>
            <input
              id="map-us-search"
              type="text"
              value={locationQuery}
              onChange={(e) => setLocationQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleLocationSearch();
                }
              }}
              placeholder="Jump to any US city, neighborhood, or ZIP (e.g. Austin, TX)..."
              className="min-w-0 flex-1 min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
            />
            <button
              type="button"
              disabled={searching}
              onClick={() => void handleLocationSearch()}
              aria-label="Search US location"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] disabled:opacity-60"
            >
              <IconSearch className="w-4 h-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={handleUseGps}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] shrink-0"
          >
            <IconPin className="w-4 h-4" />
            <span>My location</span>
          </button>
        </div>

        {searchResults.length > 0 && (
          <ul
            role="listbox"
            aria-label="US location search results"
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] text-xs"
          >
            {searchResults.map((item) => (
              <li key={`${item.lat}-${item.lng}`}>
                <button
                  type="button"
                  onClick={() => {
                    const shortLabel = item.displayName.split(",").slice(0, 2).join(",").trim();
                    const next: UserLocationState = {
                      lat: item.lat,
                      lng: item.lng,
                      label: shortLabel || item.displayName,
                    };
                    setUserLocation(next);
                    saveUserLocation(next);
                    setPage(1);
                    setMapCenter([item.lat, item.lng]);
                    setMapZoom(12);
                    setSearchResults([]);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 text-left text-[var(--ink)] hover:bg-[var(--subtle)]"
                >
                  {item.displayName}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 50-mile radius scope strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--subtle)] px-3.5 py-2.5 text-xs">
        {loading && tickets.length === 0 ? (
          <div className="cr-shimmer-skeleton h-4 w-72 rounded" aria-label="Loading nearby report count" />
        ) : (
          <span className="text-[var(--ink)] font-medium">
            {(() => {
              const startIdx = totalCount === 0 ? 0 : (page - 1) * 10 + 1;
              const endIdx = Math.min(totalCount, page * 10);
              const nextBatch = Math.min(10, Math.max(0, totalCount - endIdx));
              return (
                <>
                  Showing{" "}
                  <strong>
                    {startIdx}–{endIdx}
                  </strong>{" "}
                  of <strong>{totalCount}</strong> report{totalCount === 1 ? "" : "s"} within{" "}
                  <strong>{MAX_VISIBLE_RADIUS_MILES} miles</strong> of{" "}
                  <strong>{userLocation.label}</strong>
                  {nextBatch > 0 && (
                    <span className="text-[var(--muted)]">
                      . Click Next page below to see the next {nextBatch}{" "}
                      {nextBatch === 1 ? "report" : "reports"}.
                    </span>
                  )}
                </>
              );
            })()}
          </span>
        )}
      </div>

      {confirmNotice && (
        <div
          role="status"
          className="cr-badge-pop rounded-lg border border-[var(--city-border)] bg-[var(--city-bg)] px-4 py-3 text-sm font-medium text-[var(--city-fg)]"
        >
          {confirmNotice}
        </div>
      )}

      {/* Filters (applied across all pages before slicing top 10 per page) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1">
          <label htmlFor="filter-search" className="block text-xs font-semibold text-[var(--muted)]">
            Search reports
          </label>
          <input
            id="filter-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Code, title, or address..."
            className="cr-filter-select w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>
        <div className="space-y-1">
          <label htmlFor="filter-entity" className="block text-xs font-semibold text-[var(--muted)]">
            Handled by
          </label>
          <select
            id="filter-entity"
            value={entityFilter}
            onChange={(e) => {
              setEntityFilter(e.target.value);
              setPage(1);
            }}
            className="cr-filter-select w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
          >
            <option value="all">All offices</option>
            <option value="city_311">City limits</option>
            <option value="county_311">County jurisdiction</option>
            <option value="hoa">Neighborhood / HOA</option>
            <option value="state_dot">State / US highway</option>
            <option value="utility">Electric utility</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="filter-severity" className="block text-xs font-semibold text-[var(--muted)]">
            Priority
          </label>
          <select
            id="filter-severity"
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setPage(1);
            }}
            className="cr-filter-select w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
          >
            <option value="all">All priorities</option>
            <option value="safety_hazard">Safety hazard</option>
            <option value="urgent">Urgent</option>
            <option value="standard">Standard</option>
            <option value="cosmetic">Cosmetic</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="filter-status" className="block text-xs font-semibold text-[var(--muted)]">
            Status
          </label>
          <select
            id="filter-status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="cr-filter-select w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
          >
            <option value="all">All statuses</option>
            <option value="pending_confirmations">Needs confirmations</option>
            <option value="dispatched">Sent</option>
            <option value="needs_verification">Needs boundary review</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="in_progress">In progress</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>
      </div>

      {/* Mobile Map / List Switcher */}
      <div
        role="tablist"
        aria-label="Community map view mode"
        className="grid grid-cols-2 gap-1 rounded-md border border-[var(--border)] bg-[var(--surface)] p-1 sm:hidden"
      >
        <button
          ref={mapTabRef}
          type="button"
          role="tab"
          tabIndex={mobileView === "map" ? 0 : -1}
          aria-selected={mobileView === "map"}
          onClick={() => setMobileView("map")}
          onKeyDown={(e) => handleMobileTabKey(e, "map")}
          className={`min-h-[44px] rounded text-sm font-semibold ${
            mobileView === "map"
              ? "bg-[var(--brand)] text-[var(--brand-fg)]"
              : "text-[var(--muted)]"
          }`}
        >
          Map
        </button>
        <button
          ref={listTabRef}
          type="button"
          role="tab"
          tabIndex={mobileView === "list" ? 0 : -1}
          aria-selected={mobileView === "list"}
          onClick={() => setMobileView("list")}
          onKeyDown={(e) => handleMobileTabKey(e, "list")}
          className={`min-h-[44px] rounded text-sm font-semibold ${
            mobileView === "list"
              ? "bg-[var(--brand)] text-[var(--brand-fg)]"
              : "text-[var(--muted)]"
          }`}
        >
          Reports ({tickets.length})
        </button>
      </div>

      {/* Error state */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--hazard-border)] bg-[var(--hazard-bg)] p-4 text-sm text-[var(--hazard-fg)] flex items-start gap-2.5"
        >
          <IconAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Unable to load reports</p>
            <p className="text-xs mt-0.5">
              {error.includes("Supabase is not configured") ? (
                <>
                  The live map service is not connected yet.{" "}
                  <Link href="/privacy?tab=technical" className="font-semibold underline">
                    Check Technical details
                  </Link>{" "}
                  for status.
                </>
              ) : (
                error
              )}
            </p>
          </div>
        </div>
      )}

      {/* Three-state layout: Phone switches map/list, Tablet stacks 2-col cards, Desktop splits map+list */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div
          className={`lg:col-span-7 space-y-2 ${
            mobileView === "list" ? "hidden sm:block" : "block"
          }`}
        >
          <div className="relative">
            {loadingBorders && (
              <span
                role="status"
                aria-live="polite"
                className="cr-badge-pop pointer-events-none absolute right-3 top-3 z-[400] inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] shadow-sm"
              >
                <TextShimmer>Loading area borders...</TextShimmer>
              </span>
            )}
            <LeafletMap
              center={mapCenter}
              zoom={mapZoom}
              boundaries={boundaries}
              showBoundaries={showBoundaries}
              tickets={tickets}
              highlightedTicketId={hoveredTicketId}
              activeTicketId={selectedTicket?.id ?? null}
              onViewportChange={(b) => void handleViewportChange(b)}
              onSelectTicket={(ticket) => handlePinClick(ticket)}
              heightClassName="h-[420px] lg:h-[620px]"
            />
          </div>
          <details className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
            <summary className="font-semibold text-[var(--ink)] select-none">
              Map key &amp; legend
            </summary>
            <div className="mt-2.5 space-y-2 border-t border-[var(--border)] pt-2.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span className="font-semibold text-[var(--ink)]">Service areas:</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-sm border border-dashed border-[#145A46] bg-[#145A46]/5" aria-hidden="true" />
                  US States
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-sm border border-[#49555D] bg-[#49555D]/10" aria-hidden="true" />
                  County limits
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-sm border-2 border-[#145A46] bg-[#145A46]/15" aria-hidden="true" />
                  City &amp; town limits
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-sm border-2 border-[#1B4D7A] bg-[#2B74B8]/15" aria-hidden="true" />
                  Interstates &amp; highways
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3 h-3 rounded-sm border-2 border-[#2D3E4D] bg-[#4A6882]/20" aria-hidden="true" />
                  Neighborhoods / HOAs ({boundaries ? boundaries.features.filter((f) => f.properties?.entity_type === "hoa").length : 0})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-[var(--border)] pt-2">
                <span className="font-semibold text-[var(--ink)]">Markers:</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#145A46] text-[10px] font-bold text-white" aria-hidden="true">C</span>
                  City / County
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#2D3E4D] text-[10px] font-bold text-white" aria-hidden="true">H</span>
                  Neighborhood HOA
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#1B4D7A] text-[10px] font-bold text-white" aria-hidden="true">R</span>
                  Highway / Utility
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#475569] text-[10px] font-bold text-white" aria-hidden="true">#</span>
                  Needs confirmations
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#B83B17] text-[10px] font-bold text-white" aria-hidden="true">?</span>
                  Boundary review
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#9A5200] text-[10px] font-bold text-white" aria-hidden="true">W</span>
                  In progress
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#047857] text-[10px] font-bold text-white" aria-hidden="true">✓</span>
                  Resolved
                </span>
              </div>
            </div>
          </details>
        </div>

        <div
          className={`lg:col-span-5 ${
            mobileView === "map" ? "hidden sm:block" : "block"
          }`}
        >
          {loading && tickets.length === 0 ? (
            <div role="status" aria-label="Loading neighborhood reports" className="space-y-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
                >
                  <div className="flex justify-between gap-2">
                    <div className="cr-shimmer-skeleton h-4 w-28 rounded" />
                    <div className="cr-shimmer-skeleton h-5 w-24 rounded-full" />
                  </div>
                  <div className="cr-shimmer-skeleton h-4 w-3/4 rounded" />
                  <div className="cr-shimmer-skeleton h-3 w-1/2 rounded" />
                  <div className="flex gap-2">
                    <div className="cr-shimmer-skeleton h-9 w-28 rounded-md" />
                    <div className="cr-shimmer-skeleton h-9 w-28 rounded-md" />
                  </div>
                </div>
              ))}
            </div>
          ) : tickets.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-3">
              <p className="text-sm font-semibold text-[var(--ink)]">
                No reports match these filters yet.
              </p>
              <p className="text-xs text-[var(--muted)]">
                Submit a photo report or adjust the filters above to see open neighborhood issues.
              </p>
              <Link
                href="/report"
                className="cr-lift cr-btn-shimmer inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
              >
                Report an issue
              </Link>
            </div>
          ) : (
            <div className={`space-y-3 transition-opacity duration-200 ${loading ? "opacity-65" : "opacity-100"}`}>
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={`page-${page}-${entityFilter}-${severityFilter}-${statusFilter}`}
                  initial={reduceMotion ? { opacity: 0 } : { x: pageDir * 16, opacity: 0 }}
                  animate={{ x: 0, opacity: 1, transition: { duration: reduceMotion ? 0.12 : 0.22, ease: EASE_SMOOTH } }}
                  exit={reduceMotion ? { opacity: 0 } : { x: pageDir * -16, opacity: 0, transition: { duration: 0.12 } }}
                  className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-3"
                >
                  {tickets.map((ticket, idx) => {
                  const threshold = ticket.confirmation_threshold || CONFIRMATION_THRESHOLD;
                  const pct = Math.min(100, Math.round((ticket.upvotes / threshold) * 100));
                  const awaiting = ticket.status === "pending_confirmations";
                  const alreadyVoted =
                    Boolean(ticket.confirmed_by_me) || confirmedIds.has(ticket.id);
                  return (
                    <motion.article
                      layout={!reduceMotion}
                      key={ticket.id}
                      ref={(el) => {
                        if (el) cardRefs.current.set(ticket.id, el);
                        else cardRefs.current.delete(ticket.id);
                      }}
                      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, transition: { duration: 0.14 } }}
                      transition={{ duration: reduceMotion ? 0.12 : 0.24, ease: EASE_SMOOTH }}
                      onMouseEnter={() => setHoveredTicketId(ticket.id)}
                      onMouseLeave={() => setHoveredTicketId((cur) => (cur === ticket.id ? null : cur))}
                      data-stagger-item=""
                      data-stagger-index={String(idx % 6)}
                      className={`cr-lift rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 hover:border-[var(--brand)] ${
                        flashedTicketId === ticket.id ? "cr-card-flash" : ""
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-mono">
                          <span className="font-semibold text-[var(--muted)]">
                            {ticket.ticket_code}
                          </span>
                          {typeof ticket.distance_miles === "number" && (
                            <span className="rounded bg-[var(--subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
                              {ticket.distance_miles.toFixed(1)} mi away
                            </span>
                          )}
                        </div>
                        <StatusBadge status={ticket.status} />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-sm font-bold text-[var(--ink)]">{ticket.title}</h2>
                        <p className="text-xs text-[var(--muted)]">{ticket.address}</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <EntityBadge entityType={ticket.routed_entity_type} />
                        <SeverityBadge severity={ticket.severity} />
                        {ticket.reporter_verified && <VerifiedBadge />}
                        {ticket.privacy_redacted && <RedactedBadge count={ticket.redaction_count} />}
                      </div>

                      {awaiting && (
                        <div className="space-y-1.5 rounded-md border border-[var(--pending-border)] bg-[var(--pending-bg)] p-2.5 text-[11px] text-[var(--pending-fg)]">
                          <div className="flex justify-between gap-2 font-semibold">
                            <span>
                              <OdometerNumber value={ticket.upvotes} /> / {threshold} confirmations
                            </span>
                            <span>
                              {Math.max(0, threshold - ticket.upvotes)} more to auto-send
                            </span>
                          </div>
                          <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--pending-track)]">
                            <div
                              className={`relative h-full overflow-hidden rounded-full bg-[var(--pending-bar)] transition-[width] duration-[420ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] ${
                                sheenTicketId === ticket.id ? "cr-bar-sheen" : ""
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          {ticket.per_capita_basis && (
                            <p className="text-[10px] text-[var(--pending-fg)] opacity-85 font-medium">
                              {ticket.per_capita_basis}
                            </p>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={upvotingId === ticket.id || alreadyVoted}
                          aria-pressed={alreadyVoted}
                          onClick={() => void handleUpvote(ticket.id)}
                          className={`cr-confirm-detent inline-flex min-h-[44px] items-center gap-1.5 rounded-md border px-3 text-xs font-semibold transition-colors disabled:opacity-90 ${
                            sheenTicketId === ticket.id ? "cr-confirm-pop" : ""
                          } ${
                            alreadyVoted
                              ? "border-[var(--city-border)] bg-[var(--city-bg)] text-[var(--city-fg)] cursor-default"
                              : awaiting
                                ? "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
                                : "border-[var(--border-strong)] bg-[var(--subtle)] text-[var(--ink)] hover:bg-[var(--city-bg)]"
                          }`}
                        >
                          <ActionSwapBlur value={alreadyVoted ? "voted" : "vote"}>
                            {alreadyVoted ? (
                              <span className="inline-flex items-center gap-1.5">
                                <IconCheck className="w-3.5 h-3.5" />
                                <span>
                                  {awaiting ? (
                                    <>Confirmed (<OdometerNumber value={ticket.upvotes} />/{threshold})</>
                                  ) : (
                                    <>Confirmed (<OdometerNumber value={ticket.upvotes} />)</>
                                  )}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5">
                                <IconUpvote className="w-3.5 h-3.5" />
                                <span>
                                  {awaiting ? (
                                    <>Confirm issue (<OdometerNumber value={ticket.upvotes} />/{threshold})</>
                                  ) : (
                                    <>Confirm (<OdometerNumber value={ticket.upvotes} />)</>
                                  )}
                                </span>
                              </span>
                            )}
                          </ActionSwapBlur>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => openDrawer(ticket, e.currentTarget)}
                          className="inline-flex min-h-[44px] items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                        >
                          Inspect details
                        </button>
                        <a
                          href={buildGoogleMapsDirectionsUrl(ticket.lat, ticket.lng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--brand)] hover:bg-[var(--city-bg)]"
                        >
                          <IconDirections className="w-3.5 h-3.5" />
                          <span>Directions</span>
                        </a>
                      </div>
                    </motion.article>
                  );
                })}
                </motion.div>
              </AnimatePresence>

              {/* 10-per-page pagination controls */}
              {(() => {
                const startIdx = totalCount === 0 ? 0 : (page - 1) * 10 + 1;
                const endIdx = Math.min(totalCount, page * 10);
                const nextBatch = Math.min(10, Math.max(0, totalCount - endIdx));
                return (
                  <nav
                    aria-label="Reports pagination"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-xs"
                  >
                    <div className="space-y-0.5 cr-tabular">
                      <div className="font-medium text-[var(--ink)]">
                        Showing {startIdx}–{endIdx} of {totalCount} report
                        {totalCount === 1 ? "" : "s"} (Page {page} of {totalPages})
                      </div>
                      {nextBatch > 0 ? (
                        <div className="text-[var(--muted)]">
                          Click Next page to see the next {nextBatch}{" "}
                          {nextBatch === 1 ? "report" : "reports"}.
                        </div>
                      ) : (
                        totalPages > 1 && (
                          <div className="text-[var(--muted)]">
                            End of list. Click Previous page to go back.
                          </div>
                        )
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => {
                          setPageDir(-1);
                          setPage((p) => Math.max(1, p - 1));
                        }}
                        className="inline-flex min-h-[38px] items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] disabled:opacity-45"
                      >
                        Previous page
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => {
                          setPageDir(1);
                          setPage((p) => Math.min(totalPages, p + 1));
                        }}
                        className={`inline-flex min-h-[38px] items-center rounded-md px-3 font-semibold disabled:opacity-45 ${
                          page < totalPages
                            ? "bg-[var(--brand)] text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
                            : "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]"
                        }`}
                      >
                        Next page
                      </button>
                    </div>
                  </nav>
                );
              })()}
            </div>
          )}
        </div>
      </div>

      {/* Portal Slide-Over Detail Drawer strictly above navbar (z-40) and scroll-to-top (z-20) */}
      {portalMounted &&
        createPortal(
          <AnimatePresence>
            {selectedTicket && (
              <motion.div
                key="map-drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.2 }}
                className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
                role="dialog"
                aria-modal="true"
                aria-labelledby="drawer-title"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    setSelectedTicket(null);
                    lastTriggerRef.current?.focus();
                  }
                }}
              >
                <motion.div
                  key="map-drawer-panel"
                  initial={reduceMotion ? { opacity: 0 } : { x: "100%" }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={
                    reduceMotion
                      ? { opacity: 0 }
                      : { x: "100%", transition: { duration: 0.22, ease: [0.4, 0, 1, 1] } }
                  }
                  transition={{ duration: reduceMotion ? 0 : 0.3, ease: EASE_SMOOTH }}
                  className="relative z-[60] flex h-full w-full max-w-lg flex-col bg-[var(--surface)] border-l border-[var(--border)] shadow-2xl"
                >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
              <div className="min-w-0">
                <div className="text-xs font-mono text-[var(--muted)]">
                  {selectedTicket.ticket_code}
                </div>
                <h2 id="drawer-title" className="text-base font-bold text-[var(--ink)] truncate">
                  {selectedTicket.title}
                </h2>
              </div>
              <button
                ref={closeBtnRef}
                type="button"
                onClick={() => {
                  setSelectedTicket(null);
                  lastTriggerRef.current?.focus();
                }}
                aria-label="Close ticket details"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--subtle)]"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            <div
              ref={drawerBodyRef}
              onScroll={(e) => {
                const el = e.currentTarget;
                setDrawerHasMore(el.scrollHeight - el.scrollTop - el.clientHeight > 8);
              }}
              className="flex-1 overflow-y-auto p-5 space-y-4"
            >
              {selectedTicket.photo_data_url && (
                <div className="aspect-[4/3] w-full overflow-hidden rounded-md border border-[var(--border)] bg-[var(--subtle)]">
                  <img
                    src={selectedTicket.photo_data_url}
                    alt={selectedTicket.title}
                    width={640}
                    height={480}
                    className="h-full w-full object-cover"
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <EntityBadge
                  entityType={selectedTicket.routed_entity_type}
                  label={selectedTicket.routed_entity_name}
                />
                <SeverityBadge severity={selectedTicket.severity} />
                <StatusBadge status={selectedTicket.status} />
                {selectedTicket.reporter_verified && <VerifiedBadge />}
                {selectedTicket.privacy_redacted && (
                  <RedactedBadge count={selectedTicket.redaction_count} />
                )}
              </div>

              <div className="space-y-1 text-sm">
                <p className="text-[var(--ink)]">{selectedTicket.routing_reason}</p>
                <p className="text-xs text-[var(--muted)]">
                  {selectedTicket.address} ({selectedTicket.lat.toFixed(5)},{" "}
                  {selectedTicket.lng.toFixed(5)})
                </p>
                {selectedTicket.updated_by && (
                  <p className="text-xs font-semibold text-[var(--brand)]">
                    Last updated by {selectedTicket.updated_by}
                  </p>
                )}
              </div>

              {/* Before / After Fix Proof when resolved */}
              {(selectedTicket.resolution_photo_data_url || selectedTicket.resolution_note) && (
                <div className="rounded-lg border border-[var(--resolved-border)] bg-[var(--resolved-bg)] p-3.5 space-y-2 text-[var(--resolved-fg)]">
                  <div className="text-xs font-bold uppercase tracking-wide">
                    Resolution Fix Proof
                  </div>
                  {selectedTicket.resolution_note && (
                    <p className="text-xs">{selectedTicket.resolution_note}</p>
                  )}
                  {selectedTicket.resolution_photo_data_url &&
                    (selectedTicket.photo_data_url ? (
                      <BeforeAfterSlider
                        beforeSrc={selectedTicket.photo_data_url}
                        afterSrc={selectedTicket.resolution_photo_data_url}
                        beforeAlt="Before fix"
                        afterAlt="After fix"
                      />
                    ) : (
                      <div className="space-y-0.5">
                        <span className="text-[10px] font-semibold">After</span>
                        <img
                          src={selectedTicket.resolution_photo_data_url}
                          alt="After fix"
                          width={480}
                          height={300}
                          className="aspect-[16/10] w-full rounded border border-[var(--resolved-border)] object-cover"
                        />
                      </div>
                    ))}
                  {selectedTicket.resolution_ai_verdict && (
                    <p className="text-[11px] font-medium">
                      {selectedTicket.resolution_ai_verdict.flagged_mismatch
                        ? "AI flagged mismatch: "
                        : "AI Fix Verified: "}
                      {selectedTicket.resolution_ai_verdict.summary} (
                      {Math.round(selectedTicket.resolution_ai_verdict.confidence * 100)}%)
                    </p>
                  )}
                </div>
              )}

              {/* Prominent Why This Office? Ordinance Proof */}
              {selectedTicket.cited_clauses?.length > 0 && (
                <div className="rounded-lg border border-[var(--city-border)] bg-[var(--city-bg)] p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-[var(--city-fg)]">
                    <span>Why this office? (Ordinance / CC&amp;R Proof)</span>
                    <span className="font-mono text-[10px]">Policy match</span>
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {selectedTicket.cited_clauses.map((c) => (
                      <li
                        key={c.code_ref}
                        className="rounded border border-[var(--border)] bg-[var(--surface)] p-2 space-y-0.5"
                      >
                        <div className="flex justify-between font-mono text-[11px]">
                          <span className="font-semibold text-[var(--brand)]">{c.code_ref}</span>
                          <span className="text-[var(--muted)]">
                            {Math.round(c.similarity * 100)}% match
                          </span>
                        </div>
                        <div className="font-semibold text-[var(--ink)]">{c.title}</div>
                        <p className="text-[var(--muted)]">{c.excerpt}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedTicket.evidence_photos?.length > 0 && (
                <div className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--subtle)] p-3">
                  <div className="text-xs font-semibold text-[var(--muted)]">
                    Corroborating reports ({selectedTicket.evidence_photos.length})
                  </div>
                  <ul className="space-y-2 text-xs text-[var(--ink)]">
                    {selectedTicket.evidence_photos.map((ev, idx) => (
                      <li key={`${ev.added_at}-${idx}`} className="border-t border-[var(--border)] pt-2 first:border-t-0 first:pt-0">
                        {ev.note}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedTicket.agent_trace?.length > 0 && (
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
                  <ExecutionTimeline
                    heading="How we checked this report"
                    items={traceToTimelineItems(selectedTicket.agent_trace)}
                  />
                </div>
              )}

              <motion.div
                layout={!reduceMotion}
                transition={{ duration: reduceMotion ? 0.12 : 0.24, ease: EASE_SMOOTH }}
                className="space-y-2 overflow-hidden rounded-md border border-[var(--border)] bg-[var(--subtle)] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-mono font-semibold text-[var(--muted)]">
                    {formatChannelLabel(selectedTicket.dispatch_format).toUpperCase()}
                  </div>
                  <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDrawerPayloadTab("summary")}
                      className={`rounded px-2 py-0.5 font-medium ${
                        drawerPayloadTab === "summary"
                          ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                          : "text-[var(--muted)]"
                      }`}
                    >
                      Summary
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerPayloadTab("json")}
                      className={`rounded px-2 py-0.5 font-medium ${
                        drawerPayloadTab === "json"
                          ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                          : "text-[var(--muted)]"
                      }`}
                    >
                      Raw details
                    </button>
                  </div>
                </div>
                <AnimatePresence mode="wait" initial={false}>
                  {drawerPayloadTab === "summary" ? (
                    <motion.p
                      key="summary-view"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      className="text-xs leading-relaxed text-[var(--ink)] whitespace-pre-wrap break-words"
                    >
                      {selectedTicket.dispatch_format === "hoa_ccr_email"
                        ? (selectedTicket.dispatch_payload as HoaEmailPayload).body
                        : `${selectedTicket.description}\n\nAssigned to: ${selectedTicket.routed_entity_name}`}
                    </motion.p>
                  ) : (
                    <motion.pre
                      key="json-view"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      className="overflow-x-auto text-xs font-mono whitespace-pre-wrap break-words text-[var(--ink)]"
                    >
                      {JSON.stringify(selectedTicket.dispatch_payload, null, 2)}
                    </motion.pre>
                  )}
                </AnimatePresence>
              </motion.div>
            </div>

            <div
              className={`border-t border-[var(--border)] p-4 flex flex-wrap items-center justify-between gap-2 transition-shadow duration-160 ${
                drawerHasMore ? "shadow-[0_-6px_16px_rgba(0,0,0,0.08)]" : ""
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    upvotingId === selectedTicket.id ||
                    Boolean(selectedTicket.confirmed_by_me) ||
                    confirmedIds.has(selectedTicket.id)
                  }
                  onClick={() => void handleUpvote(selectedTicket.id)}
                  className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-md px-4 text-sm font-semibold transition-colors disabled:opacity-90 ${
                    Boolean(selectedTicket.confirmed_by_me) ||
                    confirmedIds.has(selectedTicket.id)
                      ? "border border-[var(--city-border)] bg-[var(--city-bg)] text-[var(--city-fg)] cursor-default"
                      : "bg-[var(--brand)] text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
                  }`}
                >
                  <ActionSwapBlur
                    value={
                      Boolean(selectedTicket.confirmed_by_me) ||
                      confirmedIds.has(selectedTicket.id)
                        ? "voted"
                        : "vote"
                    }
                  >
                    {Boolean(selectedTicket.confirmed_by_me) ||
                    confirmedIds.has(selectedTicket.id) ? (
                      <span className="inline-flex items-center gap-1.5">
                        <IconCheck className="w-4 h-4" />
                        <span>Confirmed ({selectedTicket.upvotes})</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <IconUpvote className="w-4 h-4" />
                        <span>Confirm ({selectedTicket.upvotes})</span>
                      </span>
                    )}
                  </ActionSwapBlur>
                </button>
                <a
                  href={buildGoogleMapsDirectionsUrl(
                    selectedTicket.lat,
                    selectedTicket.lng
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-sm font-semibold text-[var(--brand)] hover:bg-[var(--city-bg)]"
                >
                  <IconDirections className="w-4 h-4" />
                  <span>Directions</span>
                </a>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedTicket(null);
                  lastTriggerRef.current?.focus();
                }}
                className="inline-flex min-h-[44px] items-center rounded-md border border-[var(--border-strong)] px-4 text-sm font-medium text-[var(--ink)] hover:bg-[var(--subtle)]"
              >
                Close
              </button>
            </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
      <SlowLoadArcade
        active={loading && tickets.length === 0}
        delayMs={1000}
        title="Loading neighborhood map..."
        subtitle="Fetching nearby reports and jurisdiction borders. Play while you wait."
      />
    </>
  );
}
