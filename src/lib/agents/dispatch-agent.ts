import type {
  CitedClause,
  DispatchChannel,
  DispatchPayload,
  HoaEmailPayload,
  Open311Payload,
  UtilityDotPayload,
  VisionOutput,
} from "@/lib/types";

function deriveServiceCode(defectCategory: string, entityType: string): {
  code: string;
  name: string;
} {
  const lower = defectCategory.toLowerCase();
  if (lower.includes("pothole") || lower.includes("asphalt") || lower.includes("road")) {
    return {
      code: entityType === "county_311" ? "FC-ROAD-POTHOLE" : "PW-ROAD-POTHOLE",
      name: "Roadway Surface & Pothole Repair",
    };
  }
  if (lower.includes("drain") || lower.includes("storm") || lower.includes("culvert") || lower.includes("curb")) {
    return {
      code: entityType === "county_311" ? "FC-STORM-INLET" : "PW-CURB-STORM",
      name: "Curb & Storm Drain Repair",
    };
  }
  if (lower.includes("sign") || lower.includes("sidewalk") || lower.includes("brush")) {
    return {
      code: "PW-SIGN-SIDEWALK",
      name: "Traffic Sign & Sidewalk Maintenance",
    };
  }
  if (lower.includes("water") || lower.includes("leak") || lower.includes("manhole")) {
    return {
      code: "UTIL-WATER-MAIN",
      name: "Water Line & Valve Cover Issue",
    };
  }
  return {
    code: entityType === "county_311" ? "FC-GENERAL-311" : "PW-GENERAL-311",
    name: "General Public Right-of-Way Request",
  };
}

/**
 * Agent 3: Deterministic destination-specific Dispatch Payload Formatter.
 * Produces schema-guaranteed Open311 GeoReport v2 JSON, CC&R-cited HOA emails,
 * or structured GDOT/Utility incident reports.
 */
export function runDispatchAgent(params: {
  channel: DispatchChannel;
  entityName: string;
  entityType: string;
  endpoint: string;
  open311JurisdictionId: string | null;
  address: string;
  lat: number;
  lng: number;
  userDescription: string;
  vision: VisionOutput;
  citedClauses: CitedClause[];
  routingReason: string;
  hasPhoto: boolean;
}): DispatchPayload {
  const primaryClause = params.citedClauses[0];
  const citationSummary =
    params.citedClauses.length > 0
      ? params.citedClauses.map((c) => `${c.code_ref} (${c.title})`).join("; ")
      : "Local jurisdiction maintenance rule";

  if (params.channel === "open311_json") {
    const svc = deriveServiceCode(params.vision.defect_category, params.entityType);
    const payload: Open311Payload = {
      jurisdiction_id: params.open311JurisdictionId || "municipal-311.local",
      service_code: svc.code,
      service_name: svc.name,
      lat: Number(params.lat.toFixed(6)),
      long: Number(params.lng.toFixed(6)),
      address_string: params.address,
      description: [
        params.vision.summary,
        params.userDescription ? `Resident note: ${params.userDescription}` : "",
        `Visual evidence: ${params.vision.visual_evidence}`,
      ]
        .filter(Boolean)
        .join(" "),
      severity: params.vision.severity,
      cited_ordinance: citationSummary,
      media_attached: params.hasPhoto,
    };
    return payload;
  }

  if (params.channel === "hoa_ccr_email") {
    const ccrRefs = params.citedClauses.map((c) => c.code_ref);
    const priorityLabel =
      params.vision.severity === "safety_hazard"
        ? "Safety Hazard"
        : params.vision.severity === "urgent"
          ? "Urgent"
          : "Standard";

    const bodyLines = [
      `Hello ${params.entityName} Management,`,
      "",
      `A resident submitted a ${priorityLabel.toLowerCase()} maintenance report inside your community boundary via CivicRoute.`,
      "",
      `Issue: ${params.vision.title}`,
      `Location: ${params.address} (${params.lat.toFixed(5)}, ${params.lng.toFixed(5)})`,
      `Category / Asset: ${params.vision.defect_category} (${params.vision.asset_type})`,
      "",
      "Field Observations:",
      params.vision.summary,
      params.userDescription ? `Resident note: ${params.userDescription}` : "",
      `Visual clues: ${params.vision.visual_evidence}`,
      "",
      "Governing Community Policy Reference:",
      primaryClause
        ? `${primaryClause.code_ref}: ${primaryClause.title}. ${primaryClause.excerpt}`
        : citationSummary,
      "",
      `Routing Basis: ${params.routingReason}`,
      params.hasPhoto ? "Attachment: Field photo included with ticket record." : "",
      "",
      "Please confirm receipt and share an estimated repair window.",
      "Submitted through CivicRoute.",
    ].filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""));

    const payload: HoaEmailPayload = {
      to: params.endpoint,
      subject: `[CivicRoute ${priorityLabel}] ${params.vision.title}${
        primaryClause ? ` (${primaryClause.code_ref})` : ""
      }`,
      body: bodyLines.join("\n"),
      ccr_citations: ccrRefs,
      priority: params.vision.severity,
    };
    return payload;
  }

  const payload: UtilityDotPayload = {
    recipient: params.endpoint,
    agency_type: params.entityType === "state_dot" ? "State DOT Maintenance" : "Electric / Utility Distribution",
    route_or_corridor: params.address,
    asset_type: params.vision.asset_type,
    hazard_level: params.vision.severity,
    coordinates: {
      lat: Number(params.lat.toFixed(6)),
      lng: Number(params.lng.toFixed(6)),
    },
    cited_authority: citationSummary,
    incident_summary: [
      params.vision.summary,
      params.userDescription ? `Resident note: ${params.userDescription}` : "",
      params.vision.hazard_indicators.length > 0
        ? `Hazard indicators: ${params.vision.hazard_indicators.join(", ")}.`
        : "",
    ]
      .filter(Boolean)
      .join(" "),
    recommended_action:
      params.vision.emergency_warning
        ? "Dispatch emergency crew immediately and secure perimeter."
        : params.vision.severity === "safety_hazard"
          ? "Prioritize field crew inspection and temporary traffic/safety control."
          : "Schedule standard asset inspection and repair.",
  };
  return payload;
}
