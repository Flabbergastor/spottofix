import { GoogleGenAI, Type } from "@google/genai";
import { generateText, Output } from "ai";
import {
  PolicyRoutingOutputSchema,
  type CitedClause,
  type CompetingJurisdiction,
  type DispatchChannel,
  type EntityType,
  type PolicyRoutingOutput,
  type SpatialMatch,
  type VisionOutput,
} from "@/lib/types";

const POLICY_MODEL_DIRECT = "gemini-3.5-flash-lite";
const POLICY_MODEL_GATEWAY = "google/gemini-2.5-flash-lite";

const EMBED_CACHE_TTL_MS = 30 * 60 * 1000;
const EMBED_CACHE_MAX = 200;
const embedCache = new Map<string, { expiresAt: number; value: number[] }>();

export interface RawPolicyDoc {
  id: string;
  entity_type: string;
  jurisdiction_name: string;
  code_ref: string;
  title: string;
  content: string;
  similarity: number;
}

export async function embedIncidentText(
  apiKey: string,
  text: string
): Promise<number[]> {
  const key = text.trim().toLowerCase().slice(0, 500);
  const cached = embedCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.value;
  }

  const ai = new GoogleGenAI({ apiKey });
  const res = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: text,
    config: {
      outputDimensionality: 768,
    },
  });
  const values = res.embeddings?.[0]?.values;
  if (!values || values.length !== 768) {
    throw new Error(
      `Expected 768-dim embedding from gemini-embedding-001, got ${values?.length ?? 0}.`
    );
  }

  if (embedCache.size >= EMBED_CACHE_MAX) {
    const oldest = embedCache.keys().next().value;
    if (oldest !== undefined) embedCache.delete(oldest);
  }
  embedCache.set(key, { expiresAt: Date.now() + EMBED_CACHE_TTL_MS, value: values });
  return values;
}

export function detectEdgeAmbiguity(spatialMatches: SpatialMatch[]): {
  isAmbiguous: boolean;
  detail: string | null;
} {
  if (spatialMatches.length < 2) {
    return { isAmbiguous: false, detail: null };
  }

  const primary = spatialMatches.find((m) => m.is_contained);
  if (!primary) {
    return {
      isAmbiguous: true,
      detail: "Point falls near polygon edges without strict containment inside a single boundary.",
    };
  }

  const nearbyOther = spatialMatches.find(
    (m) =>
      m.id !== primary.id &&
      m.entity_type !== primary.entity_type &&
      m.entity_type !== "utility" &&
      ((m.is_contained && m.priority >= 70 && primary.priority >= 70) ||
        (!m.is_contained && m.distance_m <= 15) ||
        (primary.boundary_edge_distance_m <= 15 && m.is_contained))
  );

  if (nearbyOther) {
    const edgeDist = primary.is_contained
      ? Math.round(primary.boundary_edge_distance_m)
      : Math.round(nearbyOther.distance_m);
    if (primary.boundary_edge_distance_m <= 15 || (!nearbyOther.is_contained && nearbyOther.distance_m <= 15)) {
      return {
        isAmbiguous: true,
        detail: `Pin sits within ${edgeDist}m of the boundary between ${primary.name} and ${nearbyOther.name}.`,
      };
    }
  }

  return { isAmbiguous: false, detail: null };
}

function isUtilityEquipmentIssue(vision: VisionOutput, description: string): boolean {
  const hay = `${vision.defect_category} ${vision.asset_type} ${vision.title} ${description}`.toLowerCase();
  return /\b(power|electric|wire|transformer|pole|streetlight|utility|outage|gas leak)\b/.test(hay);
}

function pickBestClauses(
  policies: RawPolicyDoc[],
  entityType: string
): CitedClause[] {
  const matching = policies.filter((p) => p.entity_type === entityType);
  const chosen = (matching.length > 0 ? matching : policies).slice(0, 2);
  return chosen.map((doc) => ({
    code_ref: doc.code_ref,
    title: doc.title,
    excerpt: doc.content,
    similarity: Number(doc.similarity.toFixed(3)),
    entity_type: doc.entity_type,
    jurisdiction_name: doc.jurisdiction_name,
  }));
}

export async function runPolicyAgent(params: {
  apiKey: string;
  aiGatewayApiKey?: string;
  address: string;
  lat: number;
  lng: number;
  description: string;
  vision: VisionOutput;
  spatialMatches: SpatialMatch[];
  retrievedPolicies: RawPolicyDoc[];
  geocoderContext: string | null;
  edgeAmbiguity: { isAmbiguous: boolean; detail: string | null };
}): Promise<{
  routing: PolicyRoutingOutput;
  citedClauses: CitedClause[];
}> {
  // Deterministic 0-token fast-path when boundary match is unambiguous and not utility equipment
  const primaryMatch = params.spatialMatches.find((m) => m.is_contained);
  const utilityIssue = isUtilityEquipmentIssue(params.vision, params.description);
  if (
    !params.edgeAmbiguity.isAmbiguous &&
    primaryMatch &&
    !utilityIssue &&
    ["city_311", "county_311", "hoa", "state_dot"].includes(primaryMatch.entity_type)
  ) {
    const citedClauses = pickBestClauses(params.retrievedPolicies, primaryMatch.entity_type);
    const primaryClause = citedClauses[0];
    return {
      routing: {
        routed_entity_name: primaryMatch.name,
        routed_entity_type: primaryMatch.entity_type as EntityType,
        contact_channel: primaryMatch.contact_channel as DispatchChannel,
        contact_endpoint: primaryMatch.contact_endpoint,
        open311_jurisdiction_id: primaryMatch.open311_jurisdiction_id ?? null,
        routing_reason: primaryClause
          ? `Your pin sits inside ${primaryMatch.name} and matches local rule ${primaryClause.code_ref}.`
          : `Your pin sits inside ${primaryMatch.name}.`,
        cited_code_refs: citedClauses.map((c) => c.code_ref),
        routing_confidence: 0.91,
        competing_jurisdictions: [],
      },
      citedClauses,
    };
  }

  // Compact LLM prompt only when ambiguous, utility equipment, or unmapped
  const spatialBlock =
    params.spatialMatches.length > 0
      ? params.spatialMatches
          .slice(0, 3)
          .map(
            (m) =>
              `- ${m.name} | ${m.entity_type} | p=${m.priority} | in=${m.is_contained} | d=${m.distance_m.toFixed(0)}m | edge=${m.boundary_edge_distance_m.toFixed(0)}m | ${m.contact_channel} | ${m.contact_endpoint}`
          )
          .join("\n")
      : `None. Geocoder: ${params.geocoderContext || "Unavailable"}`;

  const policyBlock =
    params.retrievedPolicies.length > 0
      ? params.retrievedPolicies
          .slice(0, 3)
          .map(
            (p) =>
              `[${p.code_ref}] (${p.entity_type}, sim=${p.similarity.toFixed(2)}) ${p.title}: ${p.content.slice(0, 180)}`
          )
          .join("\n")
      : "None";

  const compactVision = {
    title: params.vision.title,
    defect_category: params.vision.defect_category,
    asset_type: params.vision.asset_type,
    severity: params.vision.severity,
  };

  const prompt = [
    "Route this civic issue using spatial matches first, then policies. No em dashes.",
    "Rules: power/poles/lines/streetlights -> utility; highways/guardrails -> state_dot; private gates/mailboxes -> hoa; city streets -> city_311; county roads -> county_311.",
    "If ambiguous, list both in competing_jurisdictions and set routing_confidence < 0.72. Cite only listed code_refs.",
    `Loc: ${params.address} (${params.lat.toFixed(4)}, ${params.lng.toFixed(4)}) | Ambiguous: ${params.edgeAmbiguity.isAmbiguous} (${params.edgeAmbiguity.detail || "none"})`,
    `Matches:\n${spatialBlock}`,
    `Issue: ${JSON.stringify(compactVision)} | Note: ${params.description.slice(0, 200) || "(none)"}`,
    `Policies:\n${policyBlock}`,
  ].join("\n");

  let parsed: PolicyRoutingOutput | null = null;

  if (params.aiGatewayApiKey) {
    try {
      const result = await generateText({
        model: POLICY_MODEL_GATEWAY,
        maxOutputTokens: 800,
        output: Output.object({ schema: PolicyRoutingOutputSchema }),
        prompt,
      });
      if (result.output) {
        parsed = PolicyRoutingOutputSchema.parse(result.output);
      }
    } catch (err) {
      console.warn(
        "[Policy Agent] Vercel AI Gateway failed, falling back to @google/genai:",
        err instanceof Error ? err.message : err
      );
    }
  }

  if (!parsed) {
    const ai = new GoogleGenAI({ apiKey: params.apiKey });
    const response = await ai.models.generateContent({
      model: POLICY_MODEL_DIRECT,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        maxOutputTokens: 800,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            routed_entity_name: { type: Type.STRING },
            routed_entity_type: {
              type: Type.STRING,
              enum: ["city_311", "county_311", "hoa", "state_dot", "utility"],
            },
            contact_channel: {
              type: Type.STRING,
              enum: ["open311_json", "hoa_ccr_email", "utility_dot_report"],
            },
            contact_endpoint: { type: Type.STRING },
            open311_jurisdiction_id: { type: Type.STRING, nullable: true },
            routing_reason: { type: Type.STRING },
            cited_code_refs: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            routing_confidence: { type: Type.NUMBER },
            competing_jurisdictions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  entity_name: { type: Type.STRING },
                  entity_type: {
                    type: Type.STRING,
                    enum: ["city_311", "county_311", "hoa", "state_dot", "utility"],
                  },
                  contact_channel: {
                    type: Type.STRING,
                    enum: ["open311_json", "hoa_ccr_email", "utility_dot_report"],
                  },
                  contact_endpoint: { type: Type.STRING },
                  spatial_evidence: { type: Type.STRING },
                  policy_basis: { type: Type.STRING },
                  rationale: { type: Type.STRING },
                },
                required: [
                  "entity_name",
                  "entity_type",
                  "contact_channel",
                  "contact_endpoint",
                  "spatial_evidence",
                  "policy_basis",
                  "rationale",
                ],
              },
            },
          },
          required: [
            "routed_entity_name",
            "routed_entity_type",
            "contact_channel",
            "contact_endpoint",
            "open311_jurisdiction_id",
            "routing_reason",
            "cited_code_refs",
            "routing_confidence",
            "competing_jurisdictions",
          ],
        },
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error("Policy Agent returned an empty response.");
    }

    parsed = PolicyRoutingOutputSchema.parse(JSON.parse(rawText));
  }

  const policyByRef = new Map(params.retrievedPolicies.map((p) => [p.code_ref, p]));
  const citedClauses: CitedClause[] = [];
  for (const ref of parsed.cited_code_refs) {
    const doc = policyByRef.get(ref);
    if (doc) {
      citedClauses.push({
        code_ref: doc.code_ref,
        title: doc.title,
        excerpt: doc.content,
        similarity: Number(doc.similarity.toFixed(3)),
        entity_type: doc.entity_type,
        jurisdiction_name: doc.jurisdiction_name,
      });
    }
  }
  if (citedClauses.length === 0 && params.retrievedPolicies.length > 0) {
    const top = params.retrievedPolicies[0];
    citedClauses.push({
      code_ref: top.code_ref,
      title: top.title,
      excerpt: top.content,
      similarity: Number(top.similarity.toFixed(3)),
      entity_type: top.entity_type,
      jurisdiction_name: top.jurisdiction_name,
    });
  }

  const competing: CompetingJurisdiction[] = [...parsed.competing_jurisdictions];
  if (params.edgeAmbiguity.isAmbiguous && competing.length < 2) {
    const seen = new Set(competing.map((c) => c.entity_name));
    for (const m of params.spatialMatches.slice(0, 3)) {
      if (m.entity_type === "utility") continue;
      if (!seen.has(m.name)) {
        const matchedDoc = params.retrievedPolicies.find(
          (p) => p.entity_type === m.entity_type
        );
        competing.push({
          entity_name: m.name,
          entity_type: m.entity_type as EntityType,
          contact_channel: m.contact_channel as DispatchChannel,
          contact_endpoint: m.contact_endpoint,
          spatial_evidence: m.is_contained
            ? `Inside boundary (${Math.round(m.boundary_edge_distance_m)}m from edge)`
            : `Outside boundary by ${Math.round(m.distance_m)}m`,
          policy_basis: matchedDoc ? matchedDoc.code_ref : "Boundary plat review",
          rationale: matchedDoc
            ? matchedDoc.title
            : `Candidate ${m.entity_type} owner near curb transition.`,
        });
        seen.add(m.name);
      }
      if (competing.length >= 2) break;
    }
  }

  return {
    routing: {
      ...parsed,
      routing_confidence: Math.max(0, Math.min(1, parsed.routing_confidence)),
      competing_jurisdictions: competing,
    },
    citedClauses,
  };
}
