import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runDispatchAgent } from "@/lib/agents/dispatch-agent";
import { sendDispatchEmail } from "@/lib/email-dispatch";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  deriveJurisdictionKey,
  DispatchChannelSchema,
  EntityTypeSchema,
  type CitedClause,
  type Severity,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const VerifySchema = z.object({
  entityName: z.string().min(1),
  entityType: EntityTypeSchema,
  contactChannel: DispatchChannelSchema,
  contactEndpoint: z.string().min(1),
  reviewerNote: z.string().max(400).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "Invalid ticket ID." }, { status: 400 });
  }

  let body: z.infer<typeof VerifySchema>;
  try {
    body = VerifySchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof z.ZodError
            ? err.issues[0]?.message || "Invalid verification payload."
            : "Invalid JSON body.",
      },
      { status: 400 }
    );
  }

  const { data: existing, error: fetchError } = await supabase
    .from("tickets")
    .select("*")
    .eq("id", id)
    .single();

  if (fetchError || !existing) {
    return NextResponse.json(
      { error: "Ticket not found." },
      { status: 404 }
    );
  }

  const routingReason = body.reviewerNote
    ? `Human-verified for ${body.entityName}: ${body.reviewerNote}`
    : `Human-verified owner selection from competing jurisdictions: ${body.entityName}.`;

  const citedClauses = Array.isArray(existing.cited_clauses)
    ? (existing.cited_clauses as CitedClause[])
    : [];

  const updatedPayload = runDispatchAgent({
    channel: body.contactChannel,
    entityName: body.entityName,
    entityType: body.entityType,
    endpoint: body.contactEndpoint,
    open311JurisdictionId:
      body.contactChannel === "open311_json" ? "forsythco.com" : null,
    address: existing.address,
    lat: existing.lat,
    lng: existing.lng,
    userDescription: existing.description || "",
    vision: {
      defect_category: existing.defect_category,
      asset_type: existing.asset_type,
      severity: existing.severity as Severity,
      title: existing.title,
      summary: existing.description || existing.title,
      visual_evidence: "Verified from submitted field photo.",
      hazard_indicators: [],
      defect_bbox: null,
      privacy_redactions: [],
      vision_confidence: existing.confidence,
      emergency_warning: false,
      emergency_message: null,
    },
    citedClauses,
    routingReason,
    hasPhoto: Boolean(existing.photo_data_url),
  });

  const threshold = Number(existing.confirmation_threshold || 15);
  const readyToDispatch = Number(existing.upvotes || 1) >= threshold;
  const nextStatus = readyToDispatch ? "dispatched" : "pending_confirmations";

  const { data: updated, error: updateError } = await supabase
    .from("tickets")
    .update({
      status: nextStatus,
      routed_entity_name: body.entityName,
      routed_entity_type: body.entityType,
      jurisdiction_key: deriveJurisdictionKey(body.entityType, body.entityName),
      routing_reason: routingReason,
      dispatch_format: body.contactChannel,
      dispatch_payload: updatedPayload,
      updated_by: "Boundary Reviewer",
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("*")
    .single();

  if (updateError || !updated) {
    return NextResponse.json(
      { error: `Failed to update ticket: ${updateError?.message}` },
      { status: 500 }
    );
  }

  if (!readyToDispatch) {
    return NextResponse.json({
      ticket: updated,
      dispatchLog: null,
      dispatched: false,
      deliveryMode: null,
      confirmationsNeeded: Math.max(0, threshold - Number(updated.upvotes || 1)),
    });
  }

  const { deliveryMode, externalId } = await sendDispatchEmail({
    ticketId: updated.id,
    baseUrl: req.nextUrl.origin,
    ticketCode: updated.ticket_code,
    title: updated.title,
    routedEntityName: body.entityName,
    recipient: body.contactEndpoint,
    channel: body.contactChannel,
    address: updated.address,
    payload: updatedPayload as unknown as Record<string, unknown>,
    verified: true,
  });

  const { data: logRow } = await supabase
    .from("dispatch_logs")
    .insert({
      ticket_id: updated.id,
      channel: body.contactChannel,
      recipient: body.contactEndpoint,
      delivery_mode: deliveryMode,
      status: "delivered",
      payload: updatedPayload,
      external_id: externalId,
    })
    .select("*")
    .single();

  return NextResponse.json({
    ticket: updated,
    dispatchLog: logRow ?? null,
    dispatched: true,
    deliveryMode,
  });
}
