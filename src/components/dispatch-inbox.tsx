"use client";

import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Fragment, useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { EASE_SMOOTH, SPRING_LAYOUT } from "@/lib/ease";
import { buildGoogleMapsDirectionsUrl } from "@/lib/field-storage";
import {
  CONFIRMATION_THRESHOLD,
  formatChannelLabel,
  formatEntityTypeLabel,
  MAX_VISIBLE_RADIUS_MILES,
  type CompetingJurisdiction,
  type DispatchLogRecord,
  type HoaEmailPayload,
  type TicketRecord,
} from "@/lib/types";
import {
  DEFAULT_USER_LOCATION,
  loadUserLocation,
  saveUserLocation,
  type UserLocationState,
} from "@/lib/user-location";
import { EntityBadge, SeverityBadge, StatusBadge } from "./badges";
import { BeforeAfterSlider } from "./before-after-slider";
import { ExecutionTimeline, traceToTimelineItems } from "./execution-timeline";
import { FallbackPacketModal, type FallbackPacketData } from "./fallback-packet-modal";
import { IconAlert, IconCheck, IconClose, IconCopy, IconDirections, IconPin, IconUpvote } from "./icons";
import { ActionSwapBlur } from "./motion/action-swap-blur";
import { OdometerNumber } from "./motion/odometer-number";
import { SlowLoadArcade } from "./slow-load-arcade";

type InboxTab = "pending" | "outbox" | "verification";

interface PaginationMeta {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

const DEFAULT_PAGE: PaginationMeta = {
  page: 1,
  pageSize: 10,
  totalCount: 0,
  totalPages: 1,
};

export function DispatchInbox() {
  const [activeTab, setActiveTab] = useState<InboxTab>("pending");
  const [userLocation, setUserLocation] = useState<UserLocationState>(DEFAULT_USER_LOCATION);
  const [locationLoaded, setLocationLoaded] = useState(false);
  const [page, setPage] = useState(1);

  const [pendingQueue, setPendingQueue] = useState<TicketRecord[]>([]);
  const [pendingPagination, setPendingPagination] = useState<PaginationMeta>(DEFAULT_PAGE);
  const [logs, setLogs] = useState<DispatchLogRecord[]>([]);
  const [logsPagination, setLogsPagination] = useState<PaginationMeta>(DEFAULT_PAGE);
  const [queue, setQueue] = useState<TicketRecord[]>([]);
  const [verifyPagination, setVerifyPagination] = useState<PaginationMeta>(DEFAULT_PAGE);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [payloadView, setPayloadView] = useState<"summary" | "raw">("summary");
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [confirmedIds, setConfirmedIds] = useState<Set<string>>(() => new Set());
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "confirmations" | "priority">("newest");
  const [inspectedTicket, setInspectedTicket] = useState<TicketRecord | null>(null);
  const [packetData, setPacketData] = useState<FallbackPacketData | null>(null);
  const [sheenTicketId, setSheenTicketId] = useState<string | null>(null);
  const [portalMounted, setPortalMounted] = useState(false);
  const [refreshSpinKey, setRefreshSpinKey] = useState(0);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setPortalMounted(true);
  }, []);

  useEffect(() => {
    if (!inspectedTicket) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setInspectedTicket(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [inspectedTicket]);

  useEffect(() => {
    setUserLocation(loadUserLocation());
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

  const loadInbox = useCallback(async () => {
    if (!locationLoaded) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        lat: userLocation.lat.toFixed(5),
        lng: userLocation.lng.toFixed(5),
        page: String(page),
        sort: sortBy,
      });
      if (debouncedSearch) qs.set("q", debouncedSearch);
      if (priorityFilter !== "all") qs.set("severity", priorityFilter);
      const res = await fetch(`/api/inbox?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not load nearby activity.");
      }
      const pendingRows = (data.pendingQueue ?? []) as TicketRecord[];
      const verifyRows = (data.verificationQueue ?? []) as TicketRecord[];
      setPendingQueue(pendingRows);
      setPendingPagination(data.pendingPagination ?? DEFAULT_PAGE);
      setLogs((data.dispatchLogs ?? []) as DispatchLogRecord[]);
      setLogsPagination(data.logsPagination ?? DEFAULT_PAGE);
      setQueue(verifyRows);
      setVerifyPagination(data.verificationPagination ?? DEFAULT_PAGE);
      setConfirmedIds((prev) => {
        const next = new Set(prev);
        for (const r of [...pendingRows, ...verifyRows]) {
          if (r.confirmed_by_me) next.add(r.id);
        }
        if (Array.isArray(data.confirmedTicketIds)) {
          for (const cid of data.confirmedTicketIds as string[]) {
            next.add(cid);
          }
        }
        return next;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load nearby activity."
      );
    } finally {
      setLoading(false);
      setHasLoadedOnce(true);
    }
  }, [locationLoaded, userLocation.lat, userLocation.lng, page, debouncedSearch, priorityFilter, sortBy]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setError("Location access is unavailable in this browser. Search a city or ZIP on the Map page instead.");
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
      },
      () => {
        setError("Location access was blocked. Search a city or ZIP on the Map page instead.");
      }
    );
  };

  const handleConfirmPending = async (ticket: TicketRecord) => {
    if (confirmedIds.has(ticket.id) || ticket.confirmed_by_me) return;
    setConfirmingId(ticket.id);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/tickets/${ticket.id}/upvote`, { method: "POST" });
      const data = await res.json();
      if (res.status === 409 || data.alreadyConfirmed) {
        setConfirmedIds((prev) => new Set(prev).add(ticket.id));
        setNotice(data.error || `You already confirmed ${ticket.ticket_code}.`);
        return;
      }
      if (!res.ok) throw new Error(data.error || "Could not confirm issue.");
      setSheenTicketId(ticket.id);
      window.setTimeout(() => setSheenTicketId((cur) => (cur === ticket.id ? null : cur)), 600);
      setConfirmedIds((prev) => new Set(prev).add(ticket.id));
      const updated = data.ticket as TicketRecord;
      const threshold = Number(data.confirmationThreshold || CONFIRMATION_THRESHOLD);
      if (data.autoDispatched) {
        setNotice(
          `Threshold reached (${updated.upvotes}/${threshold})! ${updated.ticket_code} was automatically dispatched to ${updated.routed_entity_name}.`
        );
      } else {
        setNotice(
          `Confirmed ${updated.ticket_code} (${updated.upvotes}/${threshold} confirmations).`
        );
      }
      await loadInbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not confirm issue.");
    } finally {
      setConfirmingId(null);
    }
  };

  const handleCopy = (id: string, log: DispatchLogRecord) => {
    const text =
      log.channel === "hoa_ccr_email"
        ? `To: ${(log.payload as HoaEmailPayload).to}\nSubject: ${
            (log.payload as HoaEmailPayload).subject
          }\n\n${(log.payload as HoaEmailPayload).body}`
        : JSON.stringify(log.payload, null, 2);

    navigator.clipboard?.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    });
  };

  const handleVerifyOwner = async (
    ticket: TicketRecord,
    choice: CompetingJurisdiction
  ) => {
    const key = `${ticket.id}:${choice.entity_name}`;
    setVerifyingKey(key);
    setNotice(null);
    setError(null);
    try {
      const res = await fetch(`/api/tickets/${ticket.id}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityName: choice.entity_name,
          entityType: choice.entity_type,
          contactChannel: choice.contact_channel,
          contactEndpoint: choice.contact_endpoint,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Owner confirmation failed.");
      }
      setNotice(
        data.dispatched
          ? `Confirmed ${choice.entity_name} and dispatched ${ticket.ticket_code} (threshold reached).`
          : `Confirmed owner ${choice.entity_name} for ${ticket.ticket_code}. Moved to Waiting for confirmations (${data.confirmationsNeeded} more needed to send).`
      );
      await loadInbox();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not confirm ticket owner."
      );
    } finally {
      setVerifyingKey(null);
    }
  };

  const filteredPending = pendingQueue;
  const filteredLogs = logs;

  const activePagination =
    activeTab === "pending"
      ? pendingPagination
      : activeTab === "outbox"
        ? logsPagination
        : verifyPagination;

  return (
    <>
      <section className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
            Community activity
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Reports stay local until a representative quorum (scaled by US Census 2020 population) confirms them, then automatically send to the right office.
          </p>
        </div>
        <div className="flex flex-nowrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleUseGps}
            className="cr-lift inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
          >
            <IconPin className="w-4 h-4 shrink-0" />
            <span>My location</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setRefreshSpinKey((k) => k + 1);
              void loadInbox();
            }}
            className="cr-lift inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-4 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] transition-colors"
          >
            <svg
              key={`ref-${refreshSpinKey}`}
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className={loading ? "cr-refresh-spin" : refreshSpinKey > 0 ? "cr-refresh-spin-once" : ""}
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <path d="M21 3v6h-6" />
            </svg>
            <span>Refresh</span>
          </button>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--subtle)] px-3.5 py-2.5 text-xs">
        <span className="font-medium text-[var(--ink)]">
          Showing reports within <strong>{MAX_VISIBLE_RADIUS_MILES} miles</strong> of{" "}
          <strong>{userLocation.label}</strong> · 10 per page
        </span>
        <span className="text-[var(--muted)]">
          Dynamic per-capita threshold (US Census 2020 population)
        </span>
      </div>

      {/* 3-Tab Switcher with gliding layoutId indicator */}
      <div
        role="tablist"
        aria-label="Community activity views"
        onKeyDown={(e) => {
          const order: InboxTab[] = ["pending", "outbox", "verification"];
          const idx = order.indexOf(activeTab);
          if (e.key === "ArrowRight") {
            e.preventDefault();
            setActiveTab(order[(idx + 1) % order.length]);
            setPage(1);
          } else if (e.key === "ArrowLeft") {
            e.preventDefault();
            setActiveTab(order[(idx - 1 + order.length) % order.length]);
            setPage(1);
          }
        }}
        className="inline-flex w-full sm:w-auto flex-wrap rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-1 gap-1"
      >
        {(
          [
            {
              id: "pending" as const,
              title: "Waiting for confirmations",
              count: pendingPagination.totalCount,
            },
            {
              id: "outbox" as const,
              title: "Sent reports",
              count: logsPagination.totalCount,
            },
            {
              id: "verification" as const,
              title: "Boundary review",
              count: verifyPagination.totalCount,
            },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setActiveTab(tab.id);
                setPage(1);
              }}
              className={`relative flex-1 sm:flex-none min-h-[44px] rounded-md px-3.5 text-xs sm:text-sm font-semibold transition-colors cr-tabular ${
                active
                  ? "text-[var(--brand-fg)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {active && (
                <motion.span
                  layoutId="activity-tab-pill"
                  transition={reduceMotion ? { duration: 0 } : SPRING_LAYOUT}
                  aria-hidden="true"
                  className="absolute inset-0 rounded-md bg-[var(--brand)]"
                />
              )}
              <span className="relative z-10 inline-flex items-center gap-1.5">
                <span>{tab.title}</span>
                {hasLoadedOnce ? (
                  <span key={`${tab.id}-${tab.count}`} className="cr-count-pop">
                    ({tab.count})
                  </span>
                ) : (
                  <span
                    aria-hidden="true"
                    className="cr-shimmer-skeleton inline-block h-3.5 w-6 rounded opacity-70"
                  />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search, Priority filter, and Sort controls */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <div className="sm:col-span-6">
          <label htmlFor="activity-search" className="sr-only">
            Search activity reports
          </label>
          <input
            id="activity-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by code, title, address, or office..."
            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="activity-priority" className="sr-only">
            Filter by priority
          </label>
          <select
            id="activity-priority"
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              setPage(1);
            }}
            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs sm:text-sm text-[var(--ink)]"
          >
            <option value="all">All priorities</option>
            <option value="safety_hazard">Safety hazard</option>
            <option value="urgent">Urgent</option>
            <option value="standard">Standard</option>
            <option value="cosmetic">Cosmetic</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <label htmlFor="activity-sort" className="sr-only">
            Sort reports
          </label>
          <select
            id="activity-sort"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as "newest" | "confirmations" | "priority");
              setPage(1);
            }}
            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs sm:text-sm text-[var(--ink)]"
          >
            <option value="newest">Sort: Newest</option>
            <option value="confirmations">Sort: Most confirmations</option>
            <option value="priority">Sort: Priority</option>
          </select>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="cr-badge-pop flex items-center gap-2 rounded-lg border border-[var(--city-border)] bg-[var(--city-bg)] p-4 text-sm font-medium text-[var(--city-fg)]"
        >
          <IconCheck className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-[var(--hazard-border)] bg-[var(--hazard-bg)] p-4 text-sm text-[var(--hazard-fg)]"
        >
          <IconAlert className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && !hasLoadedOnce ? (
        <div role="status" aria-label="Loading nearby reports" className="space-y-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
            >
              <div className="flex justify-between gap-2">
                <div className="cr-shimmer-skeleton h-4 w-32 rounded" />
                <div className="cr-shimmer-skeleton h-5 w-28 rounded-full" />
              </div>
              <div className="cr-shimmer-skeleton h-5 w-2/3 rounded" />
              <div className="cr-shimmer-skeleton h-10 w-full rounded-md" />
            </div>
          ))}
        </div>
      ) : activeTab === "pending" ? (
        <div
          role="tabpanel"
          className={`cr-preview-enter space-y-3 transition-opacity duration-200 ${
            loading ? "opacity-65" : "opacity-100"
          }`}
        >
          {filteredPending.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-3">
              <p className="text-sm font-semibold text-[var(--ink)]">
                No reports awaiting confirmations within 50 miles.
              </p>
              <Link
                href="/report"
                className="inline-flex min-h-[44px] items-center rounded-lg bg-[var(--brand)] px-4 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
              >
                Publish a new report
              </Link>
            </div>
          ) : (
            filteredPending.map((ticket) => {
              const threshold = ticket.confirmation_threshold || CONFIRMATION_THRESHOLD;
              const pct = Math.min(100, Math.round((ticket.upvotes / threshold) * 100));
              const alreadyVoted =
                Boolean(ticket.confirmed_by_me) || confirmedIds.has(ticket.id);
              return (
                <article
                  key={ticket.id}
                  className="cr-lift rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        <span className="font-bold text-[var(--ink)]">
                          {ticket.ticket_code}
                        </span>
                        {typeof ticket.distance_miles === "number" && (
                          <span className="rounded bg-[var(--subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
                            {ticket.distance_miles.toFixed(1)} mi away
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-bold text-[var(--ink)]">
                        {ticket.title}
                      </h2>
                      <p className="text-xs text-[var(--muted)]">{ticket.address}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <SeverityBadge severity={ticket.severity} />
                      <StatusBadge status={ticket.status} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <EntityBadge
                      entityType={ticket.routed_entity_type}
                      label={ticket.routed_entity_name}
                    />
                  </div>

                  <div className="space-y-1.5 rounded-md border border-[var(--pending-border)] bg-[var(--pending-bg)] p-3 text-xs text-[var(--pending-fg)]">
                    <div className="flex flex-wrap justify-between gap-2 font-semibold">
                      <span>
                        <OdometerNumber value={ticket.upvotes} /> / {threshold} resident confirmations
                      </span>
                      <span>
                        {Math.max(0, threshold - ticket.upvotes)} more needed to auto-dispatch
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-[var(--pending-track)]">
                      <div
                        className={`relative h-full overflow-hidden rounded-full bg-[var(--pending-bar)] transition-[width] duration-[420ms] [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] ${
                          sheenTicketId === ticket.id ? "cr-bar-sheen" : ""
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {ticket.per_capita_basis && (
                      <p className="text-[11px] text-[var(--pending-fg)] opacity-85 font-medium">
                        Basis: {ticket.per_capita_basis}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={confirmingId === ticket.id || alreadyVoted}
                      aria-pressed={alreadyVoted}
                      onClick={() => void handleConfirmPending(ticket)}
                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition-colors disabled:opacity-90 ${
                        alreadyVoted
                          ? "border border-[var(--city-border)] bg-[var(--city-bg)] text-[var(--city-fg)] cursor-default"
                          : "cr-lift cr-btn-shimmer bg-[var(--brand)] text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
                      }`}
                    >
                      <ActionSwapBlur value={alreadyVoted ? "voted" : "vote"}>
                        {alreadyVoted ? (
                          <span className="inline-flex items-center gap-1.5">
                            <IconCheck className="w-3.5 h-3.5" />
                            <span>Confirmed · {ticket.upvotes}/{threshold}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5">
                            <IconUpvote className="w-3.5 h-3.5" />
                            <span>
                              {confirmingId === ticket.id
                                ? "Confirming..."
                                : `Confirm issue (+1) · ${ticket.upvotes}/${threshold}`}
                            </span>
                          </span>
                        )}
                      </ActionSwapBlur>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectedTicket(ticket)}
                      className="inline-flex min-h-[44px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                    >
                      Inspect details
                    </button>
                    <a
                      href={buildGoogleMapsDirectionsUrl(ticket.lat, ticket.lng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                    >
                      <IconDirections className="w-3.5 h-3.5" />
                      <span>Directions</span>
                    </a>
                  </div>
                </article>
              );
            })
          )}
        </div>
      ) : activeTab === "outbox" ? (
        <div role="tabpanel" className="cr-preview-enter space-y-4">
          {filteredLogs.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-3">
              <p className="text-sm font-semibold text-[var(--ink)]">
                No reports match this view within 50 miles yet.
              </p>
              <p className="text-xs text-[var(--muted)]">
                Confirm pending reports in the Waiting for confirmations tab. Once a report reaches its local confirmation threshold, it sends automatically.
              </p>
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
                <table className="w-full table-fixed border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] bg-[var(--subtle)] text-xs font-semibold text-[var(--muted)]">
                      <th scope="col" className="w-[108px] px-3 py-2.5">Report</th>
                      <th scope="col" className="px-3 py-2.5">Issue &amp; recipient</th>
                      <th scope="col" className="w-[210px] px-3 py-2.5">Office</th>
                      <th scope="col" className="w-[132px] px-3 py-2.5">Priority</th>
                      <th scope="col" className="w-[108px] px-3 py-2.5">Delivery</th>
                      <th scope="col" className="w-[176px] px-3 py-2.5 text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {filteredLogs.map((log) => {
                      const isOpen = expandedId === log.id;
                      const fullTicket = log.ticket as unknown as TicketRecord | undefined;
                      return (
                        <Fragment key={log.id}>
                          <tr className="hover:bg-[var(--subtle)] transition-colors align-middle">
                            <td className="px-3 py-2.5 font-mono font-semibold text-[var(--ink)] cr-tabular whitespace-nowrap">
                              <div>{log.ticket?.ticket_code || log.ticket_id.slice(0, 8)}</div>
                              <div className="text-[10px] font-normal text-[var(--muted)]">
                                {new Date(log.sent_at).toLocaleDateString()}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 min-w-0">
                              <div className="font-semibold text-[var(--ink)] truncate">
                                {log.ticket?.title || "Sent civic report"}
                              </div>
                              <div className="font-mono text-[11px] text-[var(--muted)] truncate">
                                {log.recipient}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 overflow-hidden">
                              {log.ticket?.routed_entity_type && (
                                <div className="max-w-full overflow-hidden">
                                  <EntityBadge
                                    entityType={log.ticket.routed_entity_type}
                                    label={log.ticket.routed_entity_name}
                                  />
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              {log.ticket?.severity && (
                                <SeverityBadge severity={log.ticket.severity} />
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <span className="inline-flex rounded border border-[var(--border)] bg-[var(--subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink)]">
                                {log.delivery_mode === "brevo_live" ||
                                log.delivery_mode === "resend_live"
                                  ? "Email sent"
                                  : "Logged only"}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPacketData({
                                      ticketCode: log.ticket?.ticket_code || log.ticket_id.slice(0, 8),
                                      title: log.ticket?.title || "Sent civic report",
                                      address: log.ticket?.address || "",
                                      lat: fullTicket?.lat,
                                      lng: fullTicket?.lng,
                                      entityName: log.ticket?.routed_entity_name || "Local Office",
                                      entityType: log.ticket?.routed_entity_type || "city_311",
                                      recipient: log.recipient,
                                      citation: fullTicket?.cited_clauses?.[0]?.code_ref,
                                      summary: fullTicket?.description,
                                    })
                                  }
                                  className="inline-flex min-h-[34px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--brand)] hover:bg-[var(--city-bg)]"
                                >
                                  Send myself
                                </button>
                                <button
                                  type="button"
                                  aria-expanded={isOpen}
                                  onClick={() => {
                                    setExpandedId(isOpen ? null : log.id);
                                    setPayloadView("summary");
                                  }}
                                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:bg-[var(--city-bg)]"
                                >
                                  <span>{isOpen ? "Hide" : "Details"}</span>
                                  {!isOpen && (
                                    <span aria-hidden="true" className="cr-row-chevron">
                                      ›
                                    </span>
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>
                          {isOpen && (
                            <tr className="cr-fade-swap bg-[var(--subtle)]">
                              <td colSpan={6} className="px-4 py-4">
                                <div className="space-y-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-xs font-semibold text-[var(--muted)]">
                                        {formatChannelLabel(log.channel)}
                                      </span>
                                      <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]">
                                        <button
                                          type="button"
                                          onClick={() => setPayloadView("summary")}
                                          className={`rounded px-2 py-0.5 font-medium ${
                                            payloadView === "summary"
                                              ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                                              : "text-[var(--muted)]"
                                          }`}
                                        >
                                          Summary
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setPayloadView("raw")}
                                          className={`rounded px-2 py-0.5 font-medium ${
                                            payloadView === "raw"
                                              ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                                              : "text-[var(--muted)]"
                                          }`}
                                        >
                                          Raw details
                                        </button>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleCopy(log.id, log)}
                                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] hover:bg-[var(--city-bg)]"
                                    >
                                      <ActionSwapBlur value={copiedId === log.id ? "copied" : "copy"}>
                                        <IconCopy className="w-3.5 h-3.5" />
                                        <span>{copiedId === log.id ? "Copied" : "Copy report text"}</span>
                                      </ActionSwapBlur>
                                    </button>
                                  </div>
                                  {payloadView === "summary" ? (
                                    <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--ink)] space-y-1.5">
                                      <p>
                                        <span className="font-semibold text-[var(--muted)]">To: </span>
                                        {log.recipient}
                                      </p>
                                      <p className="whitespace-pre-wrap break-words leading-relaxed">
                                        {log.channel === "hoa_ccr_email"
                                          ? (log.payload as HoaEmailPayload).body
                                          : [
                                              log.ticket?.title,
                                              log.ticket?.address
                                                ? `Location: ${log.ticket.address}`
                                                : null,
                                              `Assigned office: ${
                                                log.ticket?.routed_entity_name || log.recipient
                                              }`,
                                            ]
                                              .filter(Boolean)
                                              .join("\n")}
                                      </p>
                                    </div>
                                  ) : (
                                    <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs whitespace-pre-wrap break-words text-[var(--ink)]">
                                      {JSON.stringify(log.payload, null, 2)}
                                    </pre>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-3">
                {logs.map((log) => (
                  <article
                    key={log.id}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                      <span className="font-semibold text-[var(--ink)]">
                        {log.ticket?.ticket_code || log.ticket_id.slice(0, 8)} ·{" "}
                        {new Date(log.sent_at).toLocaleDateString()}
                      </span>
                      <span className="rounded border border-[var(--border)] bg-[var(--subtle)] px-2 py-0.5 text-[var(--ink)]">
                        {log.delivery_mode === "brevo_live" ||
                        log.delivery_mode === "resend_live"
                          ? "Email sent"
                          : "Logged only (test mode)"}
                      </span>
                    </div>
                    <h2 className="text-sm font-bold text-[var(--ink)]">
                      {log.ticket?.title || "Sent civic report"}
                    </h2>
                    <div className="flex flex-wrap gap-1.5">
                      {log.ticket?.routed_entity_type && (
                        <EntityBadge
                          entityType={log.ticket.routed_entity_type}
                          label={log.ticket.routed_entity_name}
                        />
                      )}
                      {log.ticket?.severity && <SeverityBadge severity={log.ticket.severity} />}
                    </div>
                    <p className="text-xs text-[var(--muted)] truncate">
                      Sent to: {log.recipient}
                    </p>
                    <details className="rounded-lg border border-[var(--border)] bg-[var(--subtle)] p-3">
                      <summary className="text-xs font-semibold text-[var(--ink)]">
                        View report details
                      </summary>
                      <div className="mt-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex rounded border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]">
                            <button
                              type="button"
                              onClick={() => setPayloadView("summary")}
                              className={`rounded px-2 py-0.5 font-medium ${
                                payloadView === "summary"
                                  ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                                  : "text-[var(--muted)]"
                              }`}
                            >
                              Summary
                            </button>
                            <button
                              type="button"
                              onClick={() => setPayloadView("raw")}
                              className={`rounded px-2 py-0.5 font-medium ${
                                payloadView === "raw"
                                  ? "bg-[var(--brand)] text-[var(--brand-fg)]"
                                  : "text-[var(--muted)]"
                              }`}
                            >
                              Raw details
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy(log.id, log)}
                            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)]"
                          >
                            <ActionSwapBlur value={copiedId === log.id ? "copied" : "copy"}>
                              <IconCopy className="w-3.5 h-3.5" />
                              <span>{copiedId === log.id ? "Copied" : "Copy report text"}</span>
                            </ActionSwapBlur>
                          </button>
                        </div>
                        {payloadView === "summary" ? (
                          <p className="text-xs whitespace-pre-wrap break-words leading-relaxed text-[var(--ink)]">
                            {log.channel === "hoa_ccr_email"
                              ? (log.payload as HoaEmailPayload).body
                              : [
                                  log.ticket?.title,
                                  log.ticket?.address
                                    ? `Location: ${log.ticket.address}`
                                    : null,
                                  `Assigned office: ${
                                    log.ticket?.routed_entity_name || log.recipient
                                  }`,
                                ]
                                  .filter(Boolean)
                                  .join("\n")}
                          </p>
                        ) : (
                          <pre className="overflow-x-auto text-[11px] font-mono whitespace-pre-wrap break-words text-[var(--ink)]">
                            {JSON.stringify(log.payload, null, 2)}
                          </pre>
                        )}
                      </div>
                    </details>
                  </article>
                ))}
              </div>
            </>
          )}
        </div>
      ) : (
        <div role="tabpanel" className="cr-preview-enter space-y-4">
          {queue.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 flex flex-col items-center text-center space-y-2.5">
              <div
                aria-hidden="true"
                className="cr-empty-float flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--subtle)] text-[var(--brand)]"
              >
                <IconCheck className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-[var(--ink)]">
                Nothing waiting for boundary review within 50 miles.
              </p>
              <p className="text-xs text-[var(--muted)] max-w-md">
                Reports sitting between two neighborhood or agency boundaries appear here so someone can confirm the owner before threshold dispatch.
              </p>
            </div>
          ) : (
            queue.map((ticket) => {
              const candidates: CompetingJurisdiction[] =
                ticket.competing_jurisdictions?.length > 0
                  ? ticket.competing_jurisdictions
                  : [
                      {
                        entity_name: ticket.routed_entity_name,
                        entity_type: ticket.routed_entity_type,
                        contact_channel: ticket.dispatch_format,
                        contact_endpoint: "review-queue@civicroute.local",
                        spatial_evidence: "Primary area match",
                        policy_basis: ticket.cited_clauses?.[0]?.code_ref || "Manual review",
                        rationale: ticket.routing_reason,
                      },
                    ];

              return (
                <article
                  key={ticket.id}
                  className="cr-lift rounded-xl border border-[var(--urgent-border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        <span className="font-semibold text-[var(--ink)]">
                          {ticket.ticket_code}
                        </span>
                        {typeof ticket.distance_miles === "number" && (
                          <span className="rounded bg-[var(--subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ink)]">
                            {ticket.distance_miles.toFixed(1)} mi away
                          </span>
                        )}
                        <span className="text-[var(--muted)]">
                          {ticket.upvotes}/{ticket.confirmation_threshold || CONFIRMATION_THRESHOLD} confirmations
                        </span>
                      </div>
                      <h2 className="text-base font-bold text-[var(--ink)]">
                        {ticket.title}
                      </h2>
                      <p className="text-xs text-[var(--muted)]">{ticket.address}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <SeverityBadge severity={ticket.severity} />
                      <StatusBadge status={ticket.status} />
                    </div>
                  </div>

                  {ticket.verification_reason && (
                    <div className="rounded-md border border-[var(--urgent-border)] bg-[var(--urgent-bg)] p-3 text-xs text-[var(--urgent-fg)] flex items-start gap-2">
                      <IconAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{ticket.verification_reason}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {candidates.map((cand) => {
                      const key = `${ticket.id}:${cand.entity_name}`;
                      return (
                        <div
                          key={key}
                          className="flex flex-col justify-between gap-3 rounded-md border border-[var(--border)] bg-[var(--subtle)] p-4"
                        >
                          <div className="space-y-1.5 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-bold text-[var(--ink)]">
                                {cand.entity_name}
                              </span>
                              <span className="font-mono text-[var(--muted)]">
                                {formatEntityTypeLabel(cand.entity_type)}
                              </span>
                            </div>
                            <p className="text-[var(--ink)]">
                              <span className="font-semibold">Spatial evidence: </span>
                              {cand.spatial_evidence}
                            </p>
                            <p className="text-[var(--muted)]">{cand.rationale}</p>
                          </div>
                          <button
                            type="button"
                            disabled={verifyingKey !== null}
                            onClick={() => void handleVerifyOwner(ticket, cand)}
                            className="w-full min-h-[44px] rounded-lg bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)] disabled:opacity-60"
                          >
                            {verifyingKey === key
                              ? "Saving owner..."
                              : `Confirm owner: ${cand.entity_name}`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Shared 10-per-page pagination bar */}
      {(() => {
        const total = activePagination.totalCount;
        const pageSize = activePagination.pageSize || 10;
        const startIdx = total === 0 ? 0 : (activePagination.page - 1) * pageSize + 1;
        const endIdx = Math.min(total, activePagination.page * pageSize);
        const nextBatch = Math.min(pageSize, Math.max(0, total - endIdx));
        return (
          <nav
            aria-label="Activity pagination"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs"
          >
            <div className="space-y-0.5 cr-tabular">
              <div className="font-medium text-[var(--ink)]">
                Showing {startIdx}–{endIdx} of {total} report{total === 1 ? "" : "s"} (Page{" "}
                {activePagination.page} of {activePagination.totalPages})
              </div>
              {nextBatch > 0 ? (
                <div className="text-[var(--muted)]">
                  Click Next page to see the next {nextBatch}{" "}
                  {nextBatch === 1 ? "report" : "reports"}.
                </div>
              ) : (
                activePagination.totalPages > 1 && (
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
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[38px] items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] disabled:opacity-45"
              >
                Previous page
              </button>
              <button
                type="button"
                disabled={page >= activePagination.totalPages}
                onClick={() => setPage((p) => Math.min(activePagination.totalPages, p + 1))}
                className={`inline-flex min-h-[38px] items-center rounded-md px-3 font-semibold disabled:opacity-45 ${
                  page < activePagination.totalPages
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
      {/* Portal Inspect Details Drawer for Activity */}
      {portalMounted &&
        createPortal(
          <AnimatePresence>
            {inspectedTicket && (
              <motion.div
                key="activity-drawer-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.2 }}
                className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
                role="dialog"
                aria-modal="true"
                aria-label={`Details for ${inspectedTicket.ticket_code}`}
                onClick={(e) => {
                  if (e.target === e.currentTarget) setInspectedTicket(null);
                }}
              >
                <motion.div
                  key="activity-drawer-panel"
                  initial={reduceMotion ? { opacity: 0 } : { x: "100%" }}
                  animate={{ x: 0, opacity: 1 }}
                  exit={reduceMotion ? { opacity: 0 } : { x: "100%" }}
                  transition={{ duration: reduceMotion ? 0 : 0.28, ease: EASE_SMOOTH }}
                  className="relative z-[60] flex h-full w-full max-w-lg flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-2xl"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-[var(--muted)]">
                        {inspectedTicket.ticket_code}
                      </div>
                      <h2 className="text-base font-bold text-[var(--ink)] truncate">
                        {inspectedTicket.title}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setInspectedTicket(null)}
                      aria-label="Close report details"
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]"
                    >
                      <IconClose className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-5 space-y-4">
                    {inspectedTicket.resolution_photo_data_url && inspectedTicket.photo_data_url ? (
                      <BeforeAfterSlider
                        beforeSrc={inspectedTicket.photo_data_url}
                        afterSrc={inspectedTicket.resolution_photo_data_url}
                        beforeAlt="Before repair"
                        afterAlt="After repair"
                      />
                    ) : (
                      inspectedTicket.photo_data_url && (
                        <div className="aspect-[4/3] w-full overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--subtle)]">
                          <img
                            src={inspectedTicket.photo_data_url}
                            alt={inspectedTicket.title}
                            width={640}
                            height={480}
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )
                    )}
                    <div className="flex flex-wrap gap-2">
                      <EntityBadge
                        entityType={inspectedTicket.routed_entity_type}
                        label={inspectedTicket.routed_entity_name}
                      />
                      <SeverityBadge severity={inspectedTicket.severity} />
                      <StatusBadge status={inspectedTicket.status} />
                    </div>
                    <p className="text-sm text-[var(--ink)]">{inspectedTicket.routing_reason}</p>
                    <p className="text-xs text-[var(--muted)]">{inspectedTicket.address}</p>
                    {inspectedTicket.agent_trace?.length > 0 && (
                      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3.5">
                        <ExecutionTimeline
                          heading="How we checked this report"
                          items={traceToTimelineItems(inspectedTicket.agent_trace)}
                        />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] p-4">
                    <Link
                      href={`/map?ticket=${encodeURIComponent(inspectedTicket.ticket_code)}`}
                      className="inline-flex min-h-[42px] items-center rounded-lg bg-[var(--brand)] px-4 text-xs font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
                    >
                      Open on map
                    </Link>
                    <button
                      type="button"
                      onClick={() => setInspectedTicket(null)}
                      className="inline-flex min-h-[42px] items-center rounded-lg border border-[var(--border-strong)] px-4 text-xs font-semibold text-[var(--ink)]"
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

      <FallbackPacketModal packet={packetData} onClose={() => setPacketData(null)} />
      <SlowLoadArcade
        active={loading}
        delayMs={1000}
        title="Loading community activity..."
        subtitle="Checking nearby reports and dispatch status. Play while you wait."
      />
    </>
  );
}
