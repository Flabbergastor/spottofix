import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  CONFIRMATION_THRESHOLD,
  MAX_VISIBLE_RADIUS_MILES,
  REPORTS_PER_PAGE,
} from "@/lib/types";
import {
  attachVoterCookie,
  getConfirmedTicketIds,
  resolveVoterIdentity,
} from "@/lib/voter-identity";

export const dynamic = "force-dynamic";

const DEFAULT_LAT = 34.2073;
const DEFAULT_LNG = -84.1402;
const SENT_STATUSES = new Set(["dispatched", "acknowledged", "in_progress", "resolved"]);
const SEVERITY_RANK: Record<string, number> = {
  safety_hazard: 4,
  urgent: 3,
  standard: 2,
  cosmetic: 1,
};

function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.7613;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function sortTickets(
  list: Array<Record<string, unknown>>,
  sort: string
): Array<Record<string, unknown>> {
  return [...list].sort((a, b) => {
    if (sort === "confirmations") {
      const diff = Number(b.upvotes ?? 0) - Number(a.upvotes ?? 0);
      if (diff !== 0) return diff;
    } else if (sort === "priority") {
      const diff =
        (SEVERITY_RANK[String(b.severity || "")] ?? 0) -
        (SEVERITY_RANK[String(a.severity || "")] ?? 0);
      if (diff !== 0) return diff;
    }
    return (
      new Date(String(b.created_at || 0)).getTime() -
      new Date(String(a.created_at || 0)).getTime()
    );
  });
}

export async function GET(req: NextRequest) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      {
        error: "Supabase is not configured.",
        pendingQueue: [],
        dispatchLogs: [],
        verificationQueue: [],
      },
      { status: 503 }
    );
  }

  const sp = req.nextUrl.searchParams;
  const latRaw = sp.get("lat");
  const lngRaw = sp.get("lng");
  const lat = latRaw !== null && Number.isFinite(Number(latRaw)) ? Number(latRaw) : DEFAULT_LAT;
  const lng = lngRaw !== null && Number.isFinite(Number(lngRaw)) ? Number(lngRaw) : DEFAULT_LNG;

  const pageRaw = Number(sp.get("page") || "1");
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const pageSize = REPORTS_PER_PAGE;

  const q = (sp.get("q") || "").trim().toLowerCase();
  const severity = sp.get("severity") || "all";
  const sort = sp.get("sort") || "newest";

  const identity = await resolveVoterIdentity(req);

  const { data: allRowsRaw, error: fetchError } = await supabase
    .from("tickets")
    .select(
      "id,ticket_code,status,title,description,photo_data_url,evidence_photos,address,lat,lng,defect_category,asset_type,severity,confidence,routed_entity_name,routed_entity_type,routing_reason,cited_clauses,competing_jurisdictions,verification_reason,dispatch_format,dispatch_payload,spatial_matches,agent_trace,upvotes,confirmation_threshold,area_population,area_population_label,per_capita_basis,is_sample_demo,jurisdiction_key,reporter_verified,privacy_redacted,redaction_count,resolution_note,resolution_photo_data_url,resolution_ai_verdict,updated_by,updated_at,created_at"
    )
    .order("created_at", { ascending: false })
    .limit(1000);

  if (fetchError) {
    return NextResponse.json(
      {
        error: fetchError.message || "Failed to load nearby activity.",
        pendingQueue: [],
        dispatchLogs: [],
        verificationQueue: [],
      },
      { status: 500 }
    );
  }

  // Filter across ALL nearby reports within 50 miles BEFORE splitting & paginating to 10/page
  const nearbyFiltered = ((allRowsRaw ?? []) as Array<Record<string, unknown>>)
    .map((r): Record<string, unknown> & { distance_miles: number } => ({
      ...r,
      distance_miles: Number(
        haversineMiles(lat, lng, Number(r.lat), Number(r.lng)).toFixed(1)
      ),
    }))
    .filter((r) => r.distance_miles <= MAX_VISIBLE_RADIUS_MILES)
    .filter((r) => {
      if (severity !== "all" && r.severity !== severity) return false;
      if (q) {
        const hay = [
          r.ticket_code,
          r.title,
          r.description,
          r.address,
          r.routed_entity_name,
        ]
          .map((v) => String(v || "").toLowerCase())
          .join(" ");
        if (!hay.includes(q)) return false;
      }
      return true;
    });

  const pendingAll = sortTickets(
    nearbyFiltered.filter((r) => r.status === "pending_confirmations"),
    sort
  );
  const sentAll = sortTickets(
    nearbyFiltered.filter((r) => SENT_STATUSES.has(String(r.status))),
    sort
  );
  const verifyAll = sortTickets(
    nearbyFiltered.filter((r) => r.status === "needs_verification"),
    sort
  );

  const paginate = (items: Array<Record<string, unknown>>) => {
    const totalCount = items.length;
    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * pageSize;
    return {
      slice: items.slice(start, start + pageSize),
      meta: { page: safePage, pageSize, totalCount, totalPages },
    };
  };

  const pendingPaged = paginate(pendingAll);
  const sentPaged = paginate(sentAll);
  const verifyPaged = paginate(verifyAll);

  const checkIds = [
    ...pendingPaged.slice.map((r) => String(r.id)),
    ...verifyPaged.slice.map((r) => String(r.id)),
  ];
  const confirmedSet = await getConfirmedTicketIds(supabase, checkIds, identity);

  const pendingAnnotated = pendingPaged.slice.map((r) => ({
    ...r,
    confirmed_by_me: confirmedSet.has(String(r.id)),
  }));
  const verifyAnnotated = verifyPaged.slice.map((r) => ({
    ...r,
    confirmed_by_me: confirmedSet.has(String(r.id)),
  }));

  const logByTicketId = new Map<string, Record<string, unknown>>();
  const pagedSentIds = sentPaged.slice.map((t) => String(t.id));
  if (pagedSentIds.length > 0) {
    const existingLogsRes = await supabase
      .from("dispatch_logs")
      .select(
        "id,ticket_id,channel,recipient,delivery_mode,status,payload,external_id,sent_at"
      )
      .in("ticket_id", pagedSentIds)
      .order("sent_at", { ascending: false });
    for (const row of (existingLogsRes.data ?? []) as Array<Record<string, unknown>>) {
      const tid = String(row.ticket_id);
      if (!logByTicketId.has(tid)) {
        logByTicketId.set(tid, row);
      }
    }
  }

  const logsData = sentPaged.slice.map((t) => {
    const tid = String(t.id);
    const existing = logByTicketId.get(tid);
    const nestedTicket = {
      ticket_code: t.ticket_code,
      title: t.title,
      address: t.address,
      severity: t.severity,
      routed_entity_name: t.routed_entity_name,
      routed_entity_type: t.routed_entity_type,
      status: t.status,
      lat: t.lat,
      lng: t.lng,
      description: t.description,
      cited_clauses: t.cited_clauses,
      photo_data_url: t.photo_data_url,
      resolution_photo_data_url: t.resolution_photo_data_url,
      resolution_note: t.resolution_note,
      resolution_ai_verdict: t.resolution_ai_verdict,
      agent_trace: t.agent_trace,
      routing_reason: t.routing_reason,
    };
    if (existing) {
      return {
        ...existing,
        ticket: nestedTicket,
      };
    }
    const payloadObj = (t.dispatch_payload as Record<string, unknown>) || {};
    const fallbackRecipient =
      typeof payloadObj.to === "string"
        ? payloadObj.to
        : String(t.routed_entity_name || "Assigned office");
    return {
      id: `ticket-sent-${tid}`,
      ticket_id: tid,
      channel: String(t.dispatch_format || "open311_json"),
      recipient: fallbackRecipient,
      delivery_mode: "simulated_outbox",
      status: String(t.status || "dispatched"),
      payload: payloadObj,
      external_id: null,
      sent_at: String(t.updated_at || t.created_at),
      ticket: nestedTicket,
    };
  });

  const res = NextResponse.json({
    pendingQueue: pendingAnnotated,
    confirmedTicketIds: Array.from(confirmedSet),
    pendingPagination: pendingPaged.meta,
    dispatchLogs: logsData,
    logsPagination: sentPaged.meta,
    verificationQueue: verifyAnnotated,
    verificationPagination: verifyPaged.meta,
    radiusMiles: MAX_VISIBLE_RADIUS_MILES,
    confirmationThreshold: CONFIRMATION_THRESHOLD,
    center: { lat, lng },
  });
  return attachVoterCookie(res, identity);
}
