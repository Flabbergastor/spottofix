import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { runDispatchAgent } from "@/lib/agents/dispatch-agent";
import {
  detectEdgeAmbiguity,
  embedIncidentText,
  runPolicyAgent,
  type RawPolicyDoc,
} from "@/lib/agents/policy-agent";
import { runVisionAgent } from "@/lib/agents/vision-agent";
import { getEnvConfig } from "@/lib/env";
import { reverseGeocode } from "@/lib/nominatim";
import { resolveDynamicThreshold } from "@/lib/population-threshold";
import { getSupabaseAdmin, toPgVector } from "@/lib/supabase";
import { lookupUsJurisdictionsAtPoint } from "@/lib/us-spatial";
import type {
  AgentTraceStep,
  DuplicateMatch,
  SpatialMatch,
  TriageResult,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const TriageRequestSchema = z.object({
  imageDataUrl: z.string().min(20, "Upload a photo before running triage."),
  description: z.string().max(1200).optional().default(""),
  address: z.string().max(300).optional().default(""),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    throw new Error("Photo must be a valid base64 image data URL.");
  }
  return { mimeType: match[1], base64: match[2] };
}

export async function POST(req: NextRequest) {
  const env = getEnvConfig();
  if (!env.geminiConfigured) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not configured. Add it to .env.local to run the multi-agent triage pipeline.",
      },
      { status: 503 }
    );
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to .env.local.",
      },
      { status: 503 }
    );
  }

  let body: z.infer<typeof TriageRequestSchema>;
  try {
    body = TriageRequestSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof z.ZodError
            ? err.issues[0]?.message || "Invalid triage request payload."
            : "Invalid JSON request body.",
      },
      { status: 400 }
    );
  }

  let parsedImage: { mimeType: string; base64: string };
  try {
    parsedImage = parseDataUrl(body.imageDataUrl);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid image format." },
      { status: 400 }
    );
  }

  const trace: AgentTraceStep[] = [];

  try {
    // Stage 0: Deterministic PostGIS ST_Contains + edge distance lookup
    const s0Start = Date.now();
    const { data: spatialData, error: spatialError } = await supabase.rpc(
      "lookup_jurisdictions_at_point",
      {
        p_lat: body.lat,
        p_lng: body.lng,
        p_edge_buffer_m: 25,
      }
    );

    if (spatialError) {
      return NextResponse.json(
        {
          error: `PostGIS lookup failed (${spatialError.message}). Ensure 001_civicroute_schema.sql and 002_seed_ga_boundaries.sql have been run.`,
        },
        { status: 500 }
      );
    }

    let spatialMatches = (spatialData ?? []) as SpatialMatch[];
    let sourceLabel = "PostGIS ST_Contains";

    const hasHyperLocal = spatialMatches.some(
      (m) => m.is_contained && (m.entity_type === "hoa" || m.entity_type === "state_dot")
    );
    if (!hasHyperLocal) {
      const usMatches = await lookupUsJurisdictionsAtPoint(body.lat, body.lng);
      if (usMatches.length > 0) {
        if (spatialMatches.filter((m) => m.is_contained).length === 0) {
          spatialMatches = usMatches;
          sourceLabel = "US Census + OSM";
        } else {
          const existingKeys = new Set(
            spatialMatches.map((m) => `${m.entity_type}:${m.name.toLowerCase()}`)
          );
          let mergedAny = false;
          for (const um of usMatches) {
            const key = `${um.entity_type}:${um.name.toLowerCase()}`;
            const alreadyHasCity =
              um.entity_type === "city_311" &&
              spatialMatches.some((m) => m.is_contained && m.entity_type === "city_311");
            if (alreadyHasCity || existingKeys.has(key)) continue;
            if (
              um.entity_type === "hoa" ||
              um.entity_type === "state_dot" ||
              um.entity_type === "city_311"
            ) {
              existingKeys.add(key);
              spatialMatches.push(um);
              mergedAny = true;
            }
          }
          if (mergedAny) {
            spatialMatches.sort((a, b) => {
              if (a.is_contained !== b.is_contained) return a.is_contained ? -1 : 1;
              return b.priority - a.priority;
            });
            sourceLabel = "PostGIS + US Census/OSM";
          }
        }
      }
    }

    const edgeAmbiguity = detectEdgeAmbiguity(spatialMatches);

    let geocoderContext: string | null = null;
    let resolvedAddress = body.address.trim();

    if (spatialMatches.length === 0 || !resolvedAddress) {
      const place = await reverseGeocode(body.lat, body.lng);
      if (place) {
        if (!resolvedAddress) resolvedAddress = place.displayName;
        geocoderContext = [place.city, place.county, place.state]
          .filter(Boolean)
          .join(", ");
      }
    }
    if (!resolvedAddress) {
      resolvedAddress = `${body.lat.toFixed(5)}, ${body.lng.toFixed(5)}`;
    }

    trace.push({
      stage: "Stage 0",
      agent: sourceLabel,
      status: edgeAmbiguity.isAmbiguous
        ? "warning"
        : spatialMatches.length > 0
          ? "ok"
          : "fallback",
      latency_ms: Date.now() - s0Start,
      summary:
        spatialMatches.length > 0
          ? `${spatialMatches.filter((m) => m.is_contained).length} containing boundary(ies), ${
              edgeAmbiguity.isAmbiguous
                ? "boundary ambiguity flagged"
                : `primary: ${spatialMatches[0].name}`
            }`
          : `No boundary match; using Nominatim (${geocoderContext || "coords only"})`,
    });

    // Stage 1: Agent 1 (Gemini 2.5 Flash Vision Defect Triage)
    const s1Start = Date.now();
    const vision = await runVisionAgent({
      apiKey: env.geminiApiKey,
      aiGatewayApiKey: env.aiGatewayApiKey,
      imageBase64: parsedImage.base64,
      mimeType: parsedImage.mimeType,
      description: body.description,
    });
    trace.push({
      stage: "Stage 1",
      agent: "Agent 1: Vision",
      status: vision.emergency_warning ? "warning" : "ok",
      latency_ms: Date.now() - s1Start,
      summary: `${vision.defect_category} (${vision.severity}), vision confidence ${Math.round(
        vision.vision_confidence * 100
      )}%`,
    });

    // Stage 1b: Generate 768-dim embedding for both pgvector Policy RAG & ST_DWithin semantic dedupe
    const embStart = Date.now();
    const embedInput = [
      vision.title,
      vision.defect_category,
      vision.asset_type,
      vision.summary,
      body.description,
    ]
      .filter(Boolean)
      .join(" | ");
    const embedding = await embedIncidentText(env.geminiApiKey, embedInput);
    trace.push({
      stage: "Embed",
      agent: "gemini-embedding-001",
      status: "ok",
      latency_ms: Date.now() - embStart,
      summary: "Generated 768-dim semantic vector for RAG and deduplication",
    });

    // Stage 2a (pgvector Policy RAG) + Stage 3 (ST_DWithin 50m + cosine dedupe) in parallel
    const ragStart = Date.now();
    const pgVectorLiteral = toPgVector(embedding);
    const [policyRes, dedupeRes] = await Promise.all([
      supabase.rpc("match_policy_documents", {
        p_embedding: pgVectorLiteral,
        p_entity_types: null,
        p_limit: 4,
      }),
      supabase.rpc("find_duplicate_tickets", {
        p_lat: body.lat,
        p_lng: body.lng,
        p_radius_m: 50,
        p_embedding: pgVectorLiteral,
        p_threshold: 0.78,
      }),
    ]);

    const retrievedPolicies = (policyRes.data ?? []) as RawPolicyDoc[];
    const duplicates = (dedupeRes.data ?? []) as DuplicateMatch[];
    const parallelMs = Date.now() - ragStart;

    trace.push({
      stage: "Stage 2a",
      agent: "pgvector Policy RAG",
      status: policyRes.error ? "error" : retrievedPolicies.length > 0 ? "ok" : "warning",
      latency_ms: parallelMs,
      summary: policyRes.error
        ? `RAG query error: ${policyRes.error.message}`
        : `Retrieved ${retrievedPolicies.length} ordinance/CC&R clause(s)`,
    });

    trace.push({
      stage: "Stage 3",
      agent: "ST_DWithin + Cosine Dedupe",
      status: duplicates.length > 0 ? "warning" : dedupeRes.error ? "error" : "ok",
      latency_ms: parallelMs,
      summary: dedupeRes.error
        ? `Dedupe error: ${dedupeRes.error.message}`
        : duplicates.length > 0
          ? `Found ${duplicates.length} nearby match(es) within 50m (top sim ${Math.round(
              duplicates[0].similarity * 100
            )}%)`
          : "0 open duplicates within 50m",
    });

    // Stage 2b: Agent 2 (Jurisdiction & Policy RAG Agent)
    const s2Start = Date.now();
    const { routing, citedClauses } = await runPolicyAgent({
      apiKey: env.geminiApiKey,
      aiGatewayApiKey: env.aiGatewayApiKey,
      address: resolvedAddress,
      lat: body.lat,
      lng: body.lng,
      description: body.description,
      vision,
      spatialMatches,
      retrievedPolicies,
      geocoderContext,
      edgeAmbiguity,
    });

    const overallConfidence = Number(
      (vision.vision_confidence * 0.45 + routing.routing_confidence * 0.55).toFixed(2)
    );

    const lowConfidence = overallConfidence < 0.78;
    const needsVerification = lowConfidence || edgeAmbiguity.isAmbiguous;
    const verificationReason = edgeAmbiguity.isAmbiguous
      ? edgeAmbiguity.detail || "Pin lies close to a jurisdiction boundary."
      : lowConfidence
        ? `Combined confidence (${Math.round(
            overallConfidence * 100
          )}%) is below the 78% automated dispatch threshold.`
        : null;

    trace.push({
      stage: "Stage 2b",
      agent: "Agent 2: Policy Router",
      status: needsVerification ? "warning" : "ok",
      latency_ms: Date.now() - s2Start,
      summary: `Selected ${routing.routed_entity_name} (${Math.round(
        overallConfidence * 100
      )}% combined confidence${needsVerification ? ", gated for review" : ""})`,
    });

    // Stage 4: Agent 3 (Destination-Specific Dispatch Formatter)
    const s3Start = Date.now();
    const dispatchPayload = runDispatchAgent({
      channel: routing.contact_channel,
      entityName: routing.routed_entity_name,
      entityType: routing.routed_entity_type,
      endpoint: routing.contact_endpoint,
      open311JurisdictionId: routing.open311_jurisdiction_id,
      address: resolvedAddress,
      lat: body.lat,
      lng: body.lng,
      userDescription: body.description,
      vision,
      citedClauses,
      routingReason: routing.routing_reason,
      hasPhoto: true,
    });

    trace.push({
      stage: "Agent 3",
      agent: "Dispatch Formatter",
      status: "ok",
      latency_ms: Date.now() - s3Start,
      summary: `Built ${routing.contact_channel} payload`,
    });

    const dynamicThreshold = await resolveDynamicThreshold({
      lat: body.lat,
      lng: body.lng,
      entityType: routing.routed_entity_type,
      entityName: routing.routed_entity_name,
      severity: vision.severity,
    });

    const result: TriageResult = {
      address: resolvedAddress,
      lat: body.lat,
      lng: body.lng,
      spatial_matches: spatialMatches,
      geocoder_context: geocoderContext,
      edge_ambiguity: edgeAmbiguity.isAmbiguous,
      edge_ambiguity_detail: edgeAmbiguity.detail,
      vision,
      routed_entity_name: routing.routed_entity_name,
      routed_entity_type: routing.routed_entity_type,
      contact_channel: routing.contact_channel,
      contact_endpoint: routing.contact_endpoint,
      open311_jurisdiction_id: routing.open311_jurisdiction_id,
      routing_reason: routing.routing_reason,
      cited_clauses: citedClauses,
      competing_jurisdictions: routing.competing_jurisdictions,
      routing_confidence: routing.routing_confidence,
      overall_confidence: overallConfidence,
      needs_verification: needsVerification,
      verification_reason: verificationReason,
      dispatch_format: routing.contact_channel,
      dispatch_payload: dispatchPayload,
      duplicates,
      dynamic_threshold: dynamicThreshold,
      embedding,
      agent_trace: trace,
    };

    return NextResponse.json(result);
  } catch (err) {
    console.error("[/api/triage]", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Triage pipeline failed: ${err.message}`
            : "Triage pipeline failed.",
        agent_trace: trace,
      },
      { status: 500 }
    );
  }
}
