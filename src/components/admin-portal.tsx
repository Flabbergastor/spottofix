"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EASE_SMOOTH } from "@/lib/ease";
import type { SessionPayload } from "@/lib/auth-session";
import {
  estimateRepairCostRange,
  formatStatusLabel,
  type EntityType,
  type ResolutionAiVerdict,
  type TicketRecord,
} from "@/lib/types";
import {
  EntityBadge,
  RedactedBadge,
  SeverityBadge,
  StatusBadge,
  VerifiedBadge,
} from "./badges";
import { IconAlert, IconCheck } from "./icons";
import { SlowLoadArcade } from "./slow-load-arcade";

const JURISDICTION_OPTIONS = [
  { key: "all", label: "All jurisdictions (Guest Admin)" },
  { key: "city_cumming", label: "City of Cumming Public Works", type: "city_311" as EntityType },
  { key: "forsyth_county", label: "Forsyth County Roads & Stormwater", type: "county_311" as EntityType },
  { key: "gdot", label: "GDOT District 1", type: "state_dot" as EntityType },
  { key: "hoa_demo", label: "Neighborhood HOA", type: "hoa" as EntityType },
  { key: "utility", label: "Sawnee EMC Electric Distribution", type: "utility" as EntityType },
];

export function AdminPortal() {
  const router = useRouter();
  const [user, setUser] = useState<SessionPayload | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [tickets, setTickets] = useState<TicketRecord[]>([]);
  const [jurFilter, setJurFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Before/After AI Resolution Verification state
  const [resolvingTicket, setResolvingTicket] = useState<TicketRecord | null>(null);
  const [afterPhotoUrl, setAfterPhotoUrl] = useState<string | null>(null);
  const [resNote, setResNote] = useState("");
  const [verifyingFix, setVerifyingFix] = useState(false);
  const [aiVerdict, setAiVerdict] = useState<ResolutionAiVerdict | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "overdue" | "cost">("newest");
  const [resolvedFlashKey, setResolvedFlashKey] = useState(0);
  const [adminPage, setAdminPage] = useState(1);
  const [scopePulseKey, setScopePulseKey] = useState(0);
  const [undoToast, setUndoToast] = useState<{
    id: number;
    ticketId: string;
    ticketCode: string;
    newOwner: string;
    prevOwner: string;
    prevType: EntityType;
    prevStatus: string;
  } | null>(null);
  const [portalMounted, setPortalMounted] = useState(false);
  const undoTimerRef = useRef<number | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    setPortalMounted(true);
    return () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setAdminPage(1);
  }, [searchQuery, priorityFilter, statusFilter, sortBy, jurFilter]);

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tickets
      .filter((t) => {
        if (priorityFilter !== "all" && t.severity !== priorityFilter) return false;
        if (statusFilter === "open" && t.status === "resolved") return false;
        if (statusFilter !== "all" && statusFilter !== "open" && t.status !== statusFilter)
          return false;
        if (!q) return true;
        return (
          t.ticket_code.toLowerCase().includes(q) ||
          t.title.toLowerCase().includes(q) ||
          t.address.toLowerCase().includes(q) ||
          t.routed_entity_name.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "overdue") {
          return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        }
        if (sortBy === "cost") {
          return (
            estimateRepairCostRange(b.defect_category, b.severity).max -
            estimateRepairCostRange(a.defect_category, a.severity).max
          );
        }
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [tickets, searchQuery, priorityFilter, statusFilter, sortBy]);

  const adminTotalPages = Math.max(1, Math.ceil(filteredTickets.length / 10));
  const safeAdminPage = Math.min(adminPage, adminTotalPages);
  const pagedTickets = filteredTickets.slice(
    (safeAdminPage - 1) * 10,
    safeAdminPage * 10
  );

  const loadTickets = useCallback(async (jur: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = jur && jur !== "all" ? `?jurisdiction=${encodeURIComponent(jur)}` : "";
      const res = await fetch(`/api/admin/tickets${qs}`);
      if (res.status === 401) {
        setUser(null);
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load admin queue.");
      setTickets((data.tickets ?? []) as TicketRecord[]);
      if (data.user) setUser(data.user as SessionPayload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load queue.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data: { user?: SessionPayload | null }) => {
        const u = data.user ?? null;
        setUser(u);
        setAuthChecked(true);
        if (u && u.verifiedAgency) {
          void loadTickets("all");
        }
      })
      .catch(() => setAuthChecked(true));
  }, [loadTickets]);

  useEffect(() => {
    if (!resolvingTicket) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setResolvingTicket(null);
        setAiVerdict(null);
        setAfterPhotoUrl(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [resolvingTicket]);

  const handleSignInDemo = async () => {
    setLoading(true);
    const res = await fetch("/api/auth/demo-admin", { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setUser(data.user as SessionPayload);
      await loadTickets("all");
    }
    setLoading(false);
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setTickets([]);
    router.refresh();
  };

  const patchTicket = async (
    ticketId: string,
    payload: Record<string, unknown>,
    successMsg: string
  ) => {
    setBusyId(ticketId);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/tickets/${ticketId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed.");
      setTickets((prev) =>
        prev.map((t) => (t.id === ticketId ? (data.ticket as TicketRecord) : t))
      );
      setNotice(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setBusyId(null);
    }
  };

  const handlePickAfterFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setAfterPhotoUrl(String(reader.result));
      setAiVerdict(null);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleRunAiFixCheck = async () => {
    if (!resolvingTicket || !afterPhotoUrl) return;
    setVerifyingFix(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/tickets/${resolvingTicket.id}/verify-fix`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ afterPhotoDataUrl: afterPhotoUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI check failed.");
      setAiVerdict(data.verdict as ResolutionAiVerdict);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI check failed.");
    } finally {
      setVerifyingFix(false);
    }
  };

  const handleConfirmResolve = async () => {
    if (!resolvingTicket) return;
    await patchTicket(
      resolvingTicket.id,
      {
        status: "resolved",
        resolutionNote: resNote || "Resolved and logged via agency portal.",
        resolutionPhotoDataUrl: afterPhotoUrl,
        resolutionAiVerdict: aiVerdict,
      },
      `Marked ${resolvingTicket.ticket_code} resolved.`
    );
    setResolvedFlashKey((k) => k + 1);
    setResolvingTicket(null);
    setAfterPhotoUrl(null);
    setResNote("");
    setAiVerdict(null);
  };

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
      "Updated By",
      "Created At",
    ];
    const rows = tickets.map((t) => {
      const cost = estimateRepairCostRange(t.defect_category, t.severity);
      return [
        t.ticket_code,
        t.status,
        t.severity,
        `"${t.title.replace(/"/g, '""')}"`,
        `"${t.routed_entity_name.replace(/"/g, '""')}"`,
        `"${t.address.replace(/"/g, '""')}"`,
        t.upvotes,
        cost.min,
        cost.max,
        `"${(t.updated_by || "").replace(/"/g, '""')}"`,
        t.created_at,
      ].join(",");
    });
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `civicroute-ops-export-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const stats = useMemo(() => {
    const open = tickets.filter((t) => t.status !== "resolved");
    const overdue = open.filter(
      (t) => Date.now() - new Date(t.created_at).getTime() > 72 * 3600_000
    );
    const resolved = tickets.filter((t) => t.status === "resolved");
    let minCost = 0;
    let maxCost = 0;
    for (const t of open) {
      const est = estimateRepairCostRange(t.defect_category, t.severity);
      minCost += est.min;
      maxCost += est.max;
    }
    return {
      openCount: open.length,
      overdueCount: overdue.length,
      resolvedCount: resolved.length,
      minCost,
      maxCost,
    };
  }, [tickets]);

  if (!authChecked) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--muted)]">
        Checking admin session...
      </div>
    );
  }

  if (!user || !user.verifiedAgency) {
    return (
      <section className="mx-auto max-w-xl py-8">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8 space-y-5 text-center">
          <h1 className="text-2xl font-bold text-[var(--ink)]">
            Scoped Agency Admin Portal
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Sign in with a verified government or HOA account, or continue with a guest
            account to preview triage, reassignment, and before-and-after repair checks.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleSignInDemo()}
              className="cr-btn-shimmer inline-flex min-h-[46px] items-center rounded-lg bg-[var(--brand)] px-6 text-sm font-semibold text-[var(--brand-fg)] transition-[transform,box-shadow,background-color] duration-150 hover:-translate-y-[2px] hover:bg-[var(--brand-hover)] hover:shadow-[0_8px_24px_rgba(20,90,70,0.22)]"
            >
              {loading ? "Signing in..." : "Continue as Guest"}
            </button>
            <Link
              href="/login"
              className="cr-lift inline-flex min-h-[46px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
            >
              Sign in or request access
            </Link>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-3 border-b border-[var(--border)] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--ink)]">
              Agency dispatch portal
            </h1>
            <VerifiedBadge
              label={
                user.isDemo
                  ? "Guest"
                  : user.role === "super_admin"
                    ? "Super admin"
                    : user.role === "hoa_admin"
                      ? "HOA admin"
                      : user.role === "gov_admin"
                        ? "Agency admin"
                        : "Resident"
              }
            />
          </div>
          <p className="text-sm text-[var(--muted)]">
            Signed in as <strong>{user.email}</strong>. Update live statuses, reassign
            misrouted border tickets, and run Before/After AI repair checks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex min-h-[42px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-[42px] items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)]"
          >
            Sign out
          </button>
        </div>
      </section>

      {/* KPI & SLA Strip (#41 brief pulse on scope switch) */}
      <motion.div
        key={`kpi-strip-${scopePulseKey}`}
        initial={scopePulseKey > 0 && !reduceMotion ? { opacity: 0.6 } : { opacity: 1 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.2 }}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-xs font-semibold text-[var(--muted)]">Open queue</div>
          <div className="mt-1 text-2xl font-bold text-[var(--ink)] cr-tabular">
            {stats.openCount}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--urgent-border)] bg-[var(--urgent-bg)] p-4">
          <div className="text-xs font-semibold text-[var(--urgent-fg)]">
            Overdue SLA (&gt;72h)
          </div>
          <div className="mt-1 text-2xl font-bold text-[var(--urgent-fg)] cr-tabular">
            {stats.overdueCount}
          </div>
        </div>
        <div
          key={`resolved-kpi-${resolvedFlashKey}`}
          className={`rounded-xl border border-[var(--city-border)] bg-[var(--city-bg)] p-4 ${
            resolvedFlashKey > 0 ? "cr-kpi-flash" : ""
          }`}
        >
          <div className="text-xs font-semibold text-[var(--city-fg)]">Resolved</div>
          <div className="mt-1 text-2xl font-bold text-[var(--city-fg)] cr-tabular">
            {stats.resolvedCount}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="text-xs font-semibold text-[var(--muted)]">
            Est. open backlog
          </div>
          <div className="mt-1 text-lg sm:text-xl font-bold text-[var(--ink)] cr-tabular">
            ${stats.minCost.toLocaleString()} - ${stats.maxCost.toLocaleString()}
          </div>
        </div>
      </motion.div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-center">
        {user.role === "super_admin" && (
          <div className="lg:col-span-3">
            <label htmlFor="admin-jur-filter" className="sr-only">
              Scope view
            </label>
            <select
              id="admin-jur-filter"
              value={jurFilter}
              onChange={(e) => {
                setJurFilter(e.target.value);
                setScopePulseKey((k) => k + 1);
                void loadTickets(e.target.value);
              }}
              className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs sm:text-sm text-[var(--ink)]"
            >
              {JURISDICTION_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className={user.role === "super_admin" ? "lg:col-span-3" : "lg:col-span-4"}>
          <label htmlFor="admin-search" className="sr-only">
            Search admin queue
          </label>
          <input
            id="admin-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search code, title, address..."
            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="admin-priority" className="sr-only">
            Filter by priority
          </label>
          <select
            id="admin-priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs sm:text-sm text-[var(--ink)]"
          >
            <option value="all">All priorities</option>
            <option value="safety_hazard">Safety hazard</option>
            <option value="urgent">Urgent</option>
            <option value="standard">Standard</option>
            <option value="cosmetic">Cosmetic</option>
          </select>
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="admin-status" className="sr-only">
            Filter by status
          </label>
          <select
            id="admin-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs sm:text-sm text-[var(--ink)]"
          >
            <option value="all">All statuses</option>
            <option value="open">Open only</option>
            <option value="acknowledged">Acknowledged</option>
            <option value="in_progress">In progress</option>
            <option value="needs_verification">Boundary review</option>
            <option value="resolved">Resolved</option>
          </select>
        </div>
        <div className="lg:col-span-2">
          <label htmlFor="admin-sort" className="sr-only">
            Sort queue
          </label>
          <select
            id="admin-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "newest" | "overdue" | "cost")}
            className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs sm:text-sm text-[var(--ink)]"
          >
            <option value="newest">Sort: Newest</option>
            <option value="overdue">Sort: Overdue SLA</option>
            <option value="cost">Sort: Highest Est. Cost</option>
          </select>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="cr-badge-pop flex items-center gap-2 rounded-lg border border-[var(--city-border)] bg-[var(--city-bg)] p-3.5 text-sm font-medium text-[var(--city-fg)]"
        >
          <IconCheck className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-[var(--hazard-border)] bg-[var(--hazard-bg)] p-3.5 text-sm text-[var(--hazard-fg)]"
        >
          <IconAlert className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Before / After AI Resolution Card */}
      {resolvingTicket && (
        <section
          role="region"
          aria-label={`Resolve and verify ${resolvingTicket.ticket_code}`}
          className="cr-preview-enter rounded-xl border-2 border-[var(--brand)] bg-[var(--surface)] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-mono text-xs font-semibold text-[var(--brand)]">
                Resolve &amp; Verify · {resolvingTicket.ticket_code}
              </div>
              <h2 className="text-lg font-bold text-[var(--ink)]">
                {resolvingTicket.title}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setResolvingTicket(null);
                setAiVerdict(null);
                setAfterPhotoUrl(null);
              }}
              className="min-h-[36px] rounded-lg border border-[var(--border-strong)] px-3 text-xs font-semibold text-[var(--ink)]"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[var(--muted)]">
                Before (reported photo)
              </span>
              <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--subtle)] flex items-center justify-center text-xs text-[var(--muted)]">
                {resolvingTicket.photo_data_url ? (
                  <img
                    src={resolvingTicket.photo_data_url}
                    alt="Before repair"
                    width={640}
                    height={400}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  "No original photo attached"
                )}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-[var(--muted)]">
                After (repair verification photo)
              </span>
              <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--subtle)] flex items-center justify-center text-xs text-[var(--muted)]">
                {afterPhotoUrl ? (
                  <img
                    src={afterPhotoUrl}
                    alt="After repair"
                    width={640}
                    height={400}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  "Upload or select an after-repair photo"
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handlePickAfterFile}
                className="sr-only"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="min-h-[36px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                >
                  Upload after-photo
                </button>
                {user.isDemo && (
                  <button
                    type="button"
                    onClick={() => {
                      setAfterPhotoUrl(resolvingTicket.photo_data_url || "/samples/pothole-cumming.jpg");
                      setAiVerdict(null);
                    }}
                    className="min-h-[36px] rounded-lg border border-[var(--border)] bg-[var(--subtle)] px-3 text-xs font-medium text-[var(--ink)]"
                  >
                    Use original photo (test mismatch)
                  </button>
                )}
              </div>
            </div>
          </div>

          {afterPhotoUrl && (
            <button
              type="button"
              disabled={verifyingFix}
              onClick={() => void handleRunAiFixCheck()}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-[var(--brand)] bg-[var(--city-bg)] px-4 text-xs font-semibold text-[var(--city-fg)] hover:bg-[var(--brand)] hover:text-[var(--brand-fg)] transition-colors"
            >
              {verifyingFix
                ? "Running AI Before/After check..."
                : "Run AI Before/After Verification"}
            </button>
          )}

          {aiVerdict && (
            <div
              className={`rounded-lg border p-3.5 text-xs space-y-1 ${
                aiVerdict.flagged_mismatch
                  ? "border-[var(--hazard-border)] bg-[var(--hazard-bg)] text-[var(--hazard-fg)]"
                  : "border-[var(--city-border)] bg-[var(--city-bg)] text-[var(--city-fg)]"
              }`}
            >
              <div className="font-bold">
                {aiVerdict.flagged_mismatch
                  ? "AI Flagged Mismatch / Defect Still Visible"
                  : "AI Fix Verified"}{" "}
                ({Math.round(aiVerdict.confidence * 100)}% confidence)
              </div>
              <p>{aiVerdict.summary}</p>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="res-note" className="block text-xs font-semibold text-[var(--ink)]">
              Resolution note
            </label>
            <input
              id="res-note"
              type="text"
              value={resNote}
              onChange={(e) => setResNote(e.target.value)}
              placeholder="Example: Patched with hot-mix asphalt and compacted."
              className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
            />
          </div>

          <button
            type="button"
            disabled={busyId === resolvingTicket.id}
            onClick={() => void handleConfirmResolve()}
            className="min-h-[44px] rounded-lg bg-[var(--brand)] px-5 text-sm font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
          >
            Confirm &amp; mark resolved
          </button>
        </section>
      )}

      {/* Tickets Queue */}
      <div className="space-y-3">
        {loading && tickets.length === 0 ? (
          <div role="status" aria-label="Loading agency queue" className="space-y-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3"
              >
                <div className="cr-shimmer-skeleton h-4 w-40 rounded" />
                <div className="cr-shimmer-skeleton h-5 w-2/3 rounded" />
                <div className="cr-shimmer-skeleton h-9 w-56 rounded-lg" />
              </div>
            ))}
          </div>
        ) : filteredTickets.length === 0 ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 text-sm text-[var(--muted)]">
            No reports match your current filters right now.
          </div>
        ) : (
          <AnimatePresence mode="popLayout" initial={false}>
            {pagedTickets.map((t) => {
                const ageHours = Math.round(
                  (Date.now() - new Date(t.created_at).getTime()) / 3600_000
                );
                const overdue = t.status !== "resolved" && ageHours > 72;
                const cost = estimateRepairCostRange(t.defect_category, t.severity);

                return (
                  <motion.article
                    key={t.id}
                    layout={!reduceMotion}
                    initial={reduceMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={
                      reduceMotion
                        ? { opacity: 0 }
                        : {
                            x: 20,
                            opacity: 0,
                            height: 0,
                            transition: { duration: 0.24, ease: [0.4, 0, 0.2, 1] },
                          }
                    }
                    transition={{ duration: reduceMotion ? 0 : 0.22, ease: EASE_SMOOTH }}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3"
                  >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                      <span className="font-bold text-[var(--ink)]">{t.ticket_code}</span>
                      <span className="text-[var(--muted)]">{ageHours}h old</span>
                      {overdue && (
                        <span className="inline-flex items-center gap-1.5 rounded bg-[var(--hazard-bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--hazard-fg)] border border-[var(--hazard-border)]">
                          <span>OVERDUE SLA</span>
                        </span>
                      )}
                      <span className="text-[var(--muted)]">Est. {cost.label}</span>
                    </div>
                    <h2 className="text-base font-bold text-[var(--ink)]">{t.title}</h2>
                    <p className="text-xs text-[var(--muted)]">{t.address}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={t.status} />
                    <SeverityBadge severity={t.severity} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <EntityBadge
                    entityType={t.routed_entity_type}
                    label={t.routed_entity_name}
                  />
                  {t.reporter_verified && <VerifiedBadge />}
                  {t.privacy_redacted && <RedactedBadge count={t.redaction_count} />}
                  <span className="text-xs text-[var(--muted)] ml-1">
                    {t.upvotes} confirmation{t.upvotes === 1 ? "" : "s"}
                  </span>
                  {t.updated_by && (
                    <span className="text-xs text-[var(--brand)] ml-auto">
                      Updated by {t.updated_by}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
                  {t.status !== "acknowledged" && t.status !== "resolved" && (
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() =>
                        void patchTicket(
                          t.id,
                          { status: "acknowledged" },
                          `Acknowledged ${t.ticket_code}.`
                        )
                      }
                      className="min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
                    >
                      Acknowledge
                    </button>
                  )}
                  {t.status !== "in_progress" && t.status !== "resolved" && (
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() =>
                        void patchTicket(
                          t.id,
                          { status: "in_progress" },
                          `${t.ticket_code} marked ${formatStatusLabel("in_progress")}.`
                        )
                      }
                      className="min-h-[38px] rounded-lg bg-[var(--progress-solid-bg)] px-3 text-xs font-semibold text-[var(--progress-solid-fg)] hover:opacity-90"
                    >
                      Mark In Progress
                    </button>
                  )}
                  {t.status !== "resolved" && (
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => {
                        setResolvingTicket(t);
                        setResNote("");
                        setAfterPhotoUrl(null);
                        setAiVerdict(null);
                      }}
                      className="min-h-[38px] rounded-lg bg-[var(--brand)] px-3 text-xs font-semibold text-[var(--brand-fg)] hover:bg-[var(--brand-hover)]"
                    >
                      Resolve &amp; verify repair
                    </button>
                  )}

                  <select
                    aria-label={`Reassign ${t.ticket_code}`}
                    defaultValue=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      const opt = JURISDICTION_OPTIONS.find((o) => o.key === val);
                      if (opt && opt.type) {
                        const prevOwner = t.routed_entity_name;
                        const prevType = t.routed_entity_type;
                        const prevStatus = t.status;
                        void patchTicket(
                          t.id,
                          {
                            status: "dispatched",
                            routedEntityName: opt.label,
                            routedEntityType: opt.type,
                          },
                          `Reassigned ${t.ticket_code} to ${opt.label}.`
                        );
                        if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
                        setUndoToast({
                          id: Date.now(),
                          ticketId: t.id,
                          ticketCode: t.ticket_code,
                          newOwner: opt.label,
                          prevOwner,
                          prevType,
                          prevStatus,
                        });
                        undoTimerRef.current = window.setTimeout(() => {
                          setUndoToast(null);
                        }, 3500);
                      }
                      e.target.value = "";
                    }}
                    className="ml-auto min-h-[38px] rounded-lg border border-[var(--border-strong)] bg-[var(--subtle)] px-2.5 text-xs font-semibold text-[var(--ink)]"
                  >
                    <option value="">Reassign owner...</option>
                    {JURISDICTION_OPTIONS.filter((o) => o.key !== "all").map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
                  </motion.article>
                );
              })}
          </AnimatePresence>
        )}
      </div>

      {filteredTickets.length > 10 && (() => {
        const total = filteredTickets.length;
        const startIdx = (safeAdminPage - 1) * 10 + 1;
        const endIdx = Math.min(total, safeAdminPage * 10);
        const nextBatch = Math.min(10, Math.max(0, total - endIdx));
        return (
          <nav
            aria-label="Admin queue pagination"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs"
          >
            <div className="space-y-0.5 cr-tabular">
              <div className="font-medium text-[var(--ink)]">
                Showing {startIdx}–{endIdx} of {total} reports (Page {safeAdminPage} of{" "}
                {adminTotalPages})
              </div>
              {nextBatch > 0 ? (
                <div className="text-[var(--muted)]">
                  Click Next page to see the next {nextBatch}{" "}
                  {nextBatch === 1 ? "report" : "reports"}.
                </div>
              ) : (
                <div className="text-[var(--muted)]">
                  End of list. Click Previous page to go back.
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeAdminPage <= 1}
                onClick={() => setAdminPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[38px] items-center rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-semibold text-[var(--ink)] hover:bg-[var(--subtle)] disabled:opacity-45"
              >
                Previous page
              </button>
              <button
                type="button"
                disabled={safeAdminPage >= adminTotalPages}
                onClick={() => setAdminPage((p) => Math.min(adminTotalPages, p + 1))}
                className={`inline-flex min-h-[38px] items-center rounded-md px-3 font-semibold disabled:opacity-45 ${
                  safeAdminPage < adminTotalPages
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
      {portalMounted &&
        createPortal(
          <AnimatePresence>
            {undoToast && (
              <motion.div
                key={undoToast.id}
                role="status"
                aria-live="polite"
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.96 }}
                transition={{ duration: reduceMotion ? 0.12 : 0.22, ease: EASE_SMOOTH }}
                className="fixed bottom-5 right-5 z-[60] w-[320px] max-w-[calc(100vw-2.5rem)] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] shadow-xl"
              >
                <div className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                  <span className="text-[var(--ink)] leading-snug">
                    Reassigned <strong>{undoToast.ticketCode}</strong> to{" "}
                    <strong>{undoToast.newOwner}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const snap = undoToast;
                      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
                      setUndoToast(null);
                      void patchTicket(
                        snap.ticketId,
                        {
                          status: snap.prevStatus,
                          routedEntityName: snap.prevOwner,
                          routedEntityType: snap.prevType,
                        },
                        `Restored ${snap.ticketCode} to ${snap.prevOwner}.`
                      );
                    }}
                    className="shrink-0 font-bold text-[var(--brand)] hover:underline"
                  >
                    Undo
                  </button>
                </div>
                <div className="h-[3px] w-full bg-[var(--subtle)]">
                  <div
                    key={`cd-${undoToast.id}`}
                    className="cr-toast-countdown h-full w-full bg-[var(--brand)]"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
      <SlowLoadArcade
        active={verifyingFix || (loading && tickets.length === 0)}
        delayMs={900}
        title={verifyingFix ? "Verifying repair photo..." : "Loading agency queue..."}
        subtitle="Play a quick round while this finishes."
      />
    </div>
  );
}
