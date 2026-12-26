import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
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

export async function GET(req: NextRequest) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured.", tickets: [] },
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

  const entityType = sp.get("entity_type");
  const severity = sp.get("severity");
  const status = sp.get("status");
  const q = (sp.get("q") || "").trim().toLowerCase();

  const identity = await resolveVoterIdentity(req);

  const { data, error } = await supabase
    .from("tickets")
    .select(
      "id,ticket_code,status,title,description,photo_data_url,evidence_photos,address,lat,lng,defect_category,asset_type,severity,confidence,routed_entity_name,routed_entity_type,routing_reason,cited_clauses,competing_jurisdictions,verification_reason,dispatch_format,dispatch_payload,spatial_matches,agent_trace,upvotes,confirmation_threshold,area_population,area_population_label,per_capita_basis,is_sample_demo,jurisdiction_key,reporter_verified,privacy_redacted,redaction_count,resolution_note,resolution_photo_data_url,resolution_ai_verdict,updated_by,updated_at,created_at"
    )
    .order("created_at", { ascending: false })
    .limit(1000);

  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch nearby tickets: ${error.message}`, tickets: [] },
      { status: 500 }
    );
  }

  // Filter across ALL nearby reports within 50 miles BEFORE paginating to 10/page
  const filtered = ((data ?? []) as Array<Record<string, unknown>>)
    .map((r): Record<string, unknown> & { distance_miles: number } => ({
      ...r,
      distance_miles: Number(
        haversineMiles(lat, lng, Number(r.lat), Number(r.lng)).toFixed(1)
      ),
    }))
    .filter((r) => r.distance_miles <= MAX_VISIBLE_RADIUS_MILES)
    .filter((r) => {
      if (entityType && entityType !== "all" && r.routed_entity_type !== entityType) {
        return false;
      }
      if (severity && severity !== "all" && r.severity !== severity) {
        return false;
      }
      if (status && status !== "all" && r.status !== status) {
        return false;
      }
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

  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * pageSize;
  const paged = filtered.slice(offset, offset + pageSize);

  const ticketIds = paged.map((r) => String(r.id));
  const confirmedSet = await getConfirmedTicketIds(supabase, ticketIds, identity);
  const annotated = paged.map((r) => ({
    ...r,
    confirmed_by_me: confirmedSet.has(String(r.id)),
  }));

  const res = NextResponse.json({
    tickets: annotated,
    confirmedTicketIds: Array.from(confirmedSet),
    pagination: {
      page: safePage,
      pageSize,
      totalCount,
      totalPages,
      radiusMiles: MAX_VISIBLE_RADIUS_MILES,
      center: { lat, lng },
    },
  });
  return attachVoterCookie(res, identity);
}
