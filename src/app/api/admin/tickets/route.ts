import { NextRequest, NextResponse } from "next/server";
import { isAgencyAdmin, readSession } from "@/lib/auth-session";
import { getSupabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await readSession();
  if (!isAgencyAdmin(session) || !session) {
    return NextResponse.json({ error: "Agency admin sign-in required." }, { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const filterJurisdiction = req.nextUrl.searchParams.get("jurisdiction");
  let query = supabase
    .from("tickets")
    .select(
      "id,ticket_code,status,title,description,photo_data_url,evidence_photos,address,lat,lng,defect_category,asset_type,severity,confidence,routed_entity_name,routed_entity_type,routing_reason,cited_clauses,competing_jurisdictions,verification_reason,dispatch_format,dispatch_payload,spatial_matches,agent_trace,upvotes,confirmation_threshold,area_population,area_population_label,per_capita_basis,is_sample_demo,jurisdiction_key,reporter_verified,privacy_redacted,redaction_count,resolution_note,resolution_photo_data_url,resolution_ai_verdict,updated_by,updated_at,created_at"
    )
    .order("created_at", { ascending: false })
    .limit(1000);

  if (session.role === "super_admin") {
    if (filterJurisdiction && filterJurisdiction !== "all") {
      query = query.eq("jurisdiction_key", filterJurisdiction);
    }
  } else if (session.jurisdictionKey) {
    query = query.eq("jurisdiction_key", session.jurisdictionKey);
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json(
      { error: `Failed to fetch admin queue: ${error.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ tickets: data ?? [], user: session });
}
