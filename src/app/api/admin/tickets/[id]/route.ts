import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isAgencyAdmin, readSession } from "@/lib/auth-session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { deriveJurisdictionKey, EntityTypeSchema, TicketStatusSchema } from "@/lib/types";

export const dynamic = "force-dynamic";

const PatchTicketSchema = z.object({
  status: TicketStatusSchema.optional(),
  routedEntityName: z.string().min(2).max(160).optional(),
  routedEntityType: EntityTypeSchema.optional(),
  resolutionNote: z.string().max(1000).nullable().optional(),
  resolutionPhotoDataUrl: z.string().nullable().optional(),
  resolutionAiVerdict: z.record(z.any()).nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await readSession();
  if (!isAgencyAdmin(session) || !session) {
    return NextResponse.json({ error: "Agency admin sign-in required." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid ticket ID." }, { status: 400 });
  }

  let body: z.infer<typeof PatchTicketSchema>;
  try {
    body = PatchTicketSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof z.ZodError ? err.issues[0]?.message : "Invalid update body." },
      { status: 400 }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { data: existing, error: fetchError } = await supabase
    .from("tickets")
    .select("id,jurisdiction_key")
    .eq("id", id)
    .single();

  if (fetchError || !existing) {
    return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
  }

  if (
    session.role !== "super_admin" &&
    session.jurisdictionKey &&
    existing.jurisdiction_key !== session.jurisdictionKey
  ) {
    return NextResponse.json(
      { error: "You do not have permission to update tickets outside your jurisdiction." },
      { status: 403 }
    );
  }

  const updates: Record<string, unknown> = {
    updated_by: session.fullName || session.email,
    updated_at: new Date().toISOString(),
  };

  if (body.status) updates.status = body.status;
  if (body.routedEntityName && body.routedEntityType) {
    updates.routed_entity_name = body.routedEntityName;
    updates.routed_entity_type = body.routedEntityType;
    updates.jurisdiction_key = deriveJurisdictionKey(
      body.routedEntityType,
      body.routedEntityName
    );
    updates.routing_reason = `Reassigned by ${session.fullName || session.email} to ${body.routedEntityName}.`;
  }
  if (body.resolutionNote !== undefined) updates.resolution_note = body.resolutionNote;
  if (body.resolutionPhotoDataUrl !== undefined) {
    updates.resolution_photo_data_url = body.resolutionPhotoDataUrl;
  }
  if (body.resolutionAiVerdict !== undefined) {
    updates.resolution_ai_verdict = body.resolutionAiVerdict;
  }

  const { data: updated, error: updateError } = await supabase
    .from("tickets")
    .update(updates)
    .eq("id", id)
    .select(
      "id,ticket_code,status,title,description,photo_data_url,evidence_photos,address,lat,lng,defect_category,asset_type,severity,confidence,routed_entity_name,routed_entity_type,routing_reason,cited_clauses,competing_jurisdictions,verification_reason,dispatch_format,dispatch_payload,spatial_matches,agent_trace,upvotes,is_sample_demo,jurisdiction_key,reporter_verified,privacy_redacted,redaction_count,resolution_note,resolution_photo_data_url,resolution_ai_verdict,updated_by,updated_at,created_at"
    )
    .single();

  if (updateError || !updated) {
    return NextResponse.json(
      { error: `Failed to update ticket: ${updateError?.message}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ticket: updated });
}
