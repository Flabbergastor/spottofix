import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSession } from "@/lib/auth-session";
import { maybeAutoDispatchTicket } from "@/lib/auto-dispatch";
import { resolveDynamicThreshold } from "@/lib/population-threshold";
import { getSupabaseAdmin, toPgVector } from "@/lib/supabase";
import {
  deriveJurisdictionKey,
  DispatchChannelSchema,
  EntityTypeSchema,
  SeveritySchema,
  type TicketRecord,
} from "@/lib/types";
import { attachVoterCookie, resolveVoterIdentity } from "@/lib/voter-identity";

export const dynamic = "force-dynamic";

const MergeSchema = z.object({
  action: z.literal("merge_duplicate"),
  existingTicketId: z.string().uuid(),
  photoDataUrl: z.string().nullable().optional(),
  note: z.string().max(600).optional(),
});

const CreateTicketSchema = z.object({
  action: z.enum(["dispatch", "queue_verification"]),
  title: z.string().min(2).max(200),
  description: z.string().max(1200).default(""),
  photoDataUrl: z.string().nullable().optional(),
  address: z.string().min(2).max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  defectCategory: z.string().min(1),
  assetType: z.string().min(1),
  severity: SeveritySchema,
  confidence: z.number().min(0).max(1),
  routedEntityName: z.string().min(1),
  routedEntityType: EntityTypeSchema,
  contactChannel: DispatchChannelSchema,
  contactEndpoint: z.string().min(1),
  routingReason: z.string().min(1),
  citedClauses: z.array(z.any()).default([]),
  competingJurisdictions: z.array(z.any()).default([]),
  verificationReason: z.string().nullable().optional(),
  dispatchPayload: z.record(z.any()),
  spatialMatches: z.array(z.any()).default([]),
  agentTrace: z.array(z.any()).default([]),
  embedding: z.array(z.number()).length(768).nullable().optional(),
  isSampleDemo: z.boolean().optional().default(false),
  privacyRedacted: z.boolean().optional().default(false),
  redactionCount: z.number().int().min(0).optional().default(0),
});

const DispatchSchema = z.union([MergeSchema, CreateTicketSchema]);

function makeTicketCode(): string {
  const year = new Date().getFullYear();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `CR-${year}-${suffix}`;
}

export async function POST(req: NextRequest) {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase is not configured. Check .env.local." },
      { status: 503 }
    );
  }

  let body: z.infer<typeof DispatchSchema>;
  try {
    body = DispatchSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof z.ZodError
            ? err.issues[0]?.message || "Invalid dispatch request."
            : "Invalid JSON body.",
      },
      { status: 400 }
    );
  }

  const identity = await resolveVoterIdentity(req);

  if (body.action === "merge_duplicate") {
    const { data: beforeRow } = await supabase
      .from("tickets")
      .select("severity,upvotes")
      .eq("id", body.existingTicketId)
      .maybeSingle();

    const { data, error } = await supabase.rpc("confirm_ticket_once", {
      p_ticket_id: body.existingTicketId,
      p_voter_key: identity.voterKey,
      p_fingerprint_hash: identity.fingerprintHash,
      p_photo_data_url: body.photoDataUrl ?? null,
      p_note: body.note ?? null,
    });
    if (error || !Array.isArray(data) || !data[0]) {
      return NextResponse.json(
        { error: `Could not merge duplicate report: ${error?.message || "Unknown"}` },
        { status: 500 }
      );
    }

    const row = data[0] as {
      already_confirmed: boolean;
      ticket_row: TicketRecord;
    };

    if (row.already_confirmed) {
      const res = NextResponse.json(
        {
          alreadyConfirmed: true,
          error: "You have already confirmed this report.",
          ticket: { ...row.ticket_row, confirmed_by_me: true },
          confirmationThreshold: row.ticket_row.confirmation_threshold || 15,
        },
        { status: 409 }
      );
      return attachVoterCookie(res, identity);
    }

    const outcome = await maybeAutoDispatchTicket(
      supabase,
      row.ticket_row,
      req.nextUrl.origin
    );

    const escalated = Boolean(
      beforeRow && outcome.ticket && beforeRow.severity !== outcome.ticket.severity
    );
    const res = NextResponse.json({
      mode: "merged",
      ticket: { ...outcome.ticket, confirmed_by_me: true },
      escalated,
      previousSeverity: beforeRow?.severity ?? null,
      autoDispatched: outcome.autoDispatched,
      deliveryMode: outcome.deliveryMode,
      confirmationThreshold: outcome.ticket.confirmation_threshold || 15,
    });
    return attachVoterCookie(res, identity);
  }

  const session = await readSession();
  const jurisdictionKey = deriveJurisdictionKey(
    body.routedEntityType,
    body.routedEntityName
  );

  // Authoritative dynamic per-capita confirmation threshold from US Census 2020 POP100
  const dynamicThreshold = await resolveDynamicThreshold({
    lat: body.lat,
    lng: body.lng,
    entityType: body.routedEntityType,
    entityName: body.routedEntityName,
    severity: body.severity,
  });

  // Reports wait for representative community quorum before auto-dispatching.
  const status =
    body.action === "queue_verification"
      ? "needs_verification"
      : "pending_confirmations";
  const ticketCode = makeTicketCode();

  const { data: ticket, error: insertError } = await supabase.rpc(
    "insert_ticket_with_location",
    {
      p_ticket_code: ticketCode,
      p_status: status,
      p_title: body.title,
      p_description: body.description,
      p_photo_data_url: body.photoDataUrl ?? null,
      p_address: body.address,
      p_lat: body.lat,
      p_lng: body.lng,
      p_defect_category: body.defectCategory,
      p_asset_type: body.assetType,
      p_severity: body.severity,
      p_confidence: body.confidence,
      p_routed_entity_name: body.routedEntityName,
      p_routed_entity_type: body.routedEntityType,
      p_routing_reason: body.routingReason,
      p_cited_clauses: body.citedClauses,
      p_competing_jurisdictions: body.competingJurisdictions,
      p_verification_reason: body.verificationReason ?? null,
      p_dispatch_format: body.contactChannel,
      p_dispatch_payload: body.dispatchPayload,
      p_spatial_matches: body.spatialMatches,
      p_agent_trace: body.agentTrace,
      p_embedding: body.embedding ? toPgVector(body.embedding) : null,
      p_is_sample_demo: body.isSampleDemo,
      p_jurisdiction_key: jurisdictionKey,
      p_reporter_email: session?.email ?? null,
      p_reporter_verified: Boolean(session?.email),
      p_privacy_redacted: body.privacyRedacted,
      p_redaction_count: body.redactionCount,
      p_confirmation_threshold: dynamicThreshold.threshold,
      p_area_population: dynamicThreshold.areaPopulation,
      p_area_population_label: dynamicThreshold.areaLabel,
      p_per_capita_basis: dynamicThreshold.basisSummary,
    }
  );

  if (insertError || !ticket) {
    return NextResponse.json(
      { error: `Failed to save ticket: ${insertError?.message || "Unknown error"}` },
      { status: 500 }
    );
  }

  // Record original reporter as confirmation #1 so they cannot self-vote again
  await supabase
    .from("ticket_confirmations")
    .insert({
      ticket_id: ticket.id,
      voter_key: identity.voterKey,
      fingerprint_hash: identity.fingerprintHash,
    })
    .throwOnError()
    .then(
      () => undefined,
      () => undefined
    );

  if (status === "needs_verification") {
    const res = NextResponse.json({
      mode: "queued_for_verification",
      ticket: { ...ticket, confirmed_by_me: true },
      dispatchLog: null,
      confirmationThreshold: dynamicThreshold.threshold,
      confirmationsNeeded: Math.max(0, dynamicThreshold.threshold - 1),
      dynamicThreshold,
    });
    return attachVoterCookie(res, identity);
  }

  const res = NextResponse.json({
    mode: "pending_confirmations",
    deliveryMode: null,
    ticket: { ...ticket, confirmed_by_me: true },
    dispatchLog: null,
    confirmationThreshold: dynamicThreshold.threshold,
    confirmationsNeeded: Math.max(0, dynamicThreshold.threshold - 1),
    dynamicThreshold,
  });
  return attachVoterCookie(res, identity);
}
