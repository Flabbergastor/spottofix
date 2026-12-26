import { z } from "zod";

export const EntityTypeSchema = z.enum([
  "city_311",
  "county_311",
  "hoa",
  "state_dot",
  "utility",
]);

export type EntityType = z.infer<typeof EntityTypeSchema>;

export const DispatchChannelSchema = z.enum([
  "open311_json",
  "hoa_ccr_email",
  "utility_dot_report",
]);

export type DispatchChannel = z.infer<typeof DispatchChannelSchema>;

export const SeveritySchema = z.enum([
  "safety_hazard",
  "urgent",
  "standard",
  "cosmetic",
]);

export type Severity = z.infer<typeof SeveritySchema>;

export const CONFIRMATION_THRESHOLD = 3;
export const MAX_VISIBLE_RADIUS_MILES = 50;
export const REPORTS_PER_PAGE = 10;

export const TicketStatusSchema = z.enum([
  "pending_confirmations",
  "dispatched",
  "needs_verification",
  "acknowledged",
  "in_progress",
  "resolved",
]);

export type TicketStatus = z.infer<typeof TicketStatusSchema>;

export const UserRoleSchema = z.enum([
  "resident",
  "gov_admin",
  "hoa_admin",
  "super_admin",
]);

export type UserRole = z.infer<typeof UserRoleSchema>;

export interface SpatialMatch {
  id: string;
  name: string;
  entity_type: EntityType;
  priority: number;
  contact_channel: DispatchChannel;
  contact_endpoint: string;
  open311_jurisdiction_id: string | null;
  is_demo_seeded: boolean;
  metadata: Record<string, unknown>;
  is_contained: boolean;
  distance_m: number;
  boundary_edge_distance_m: number;
}

export interface AgentTraceStep {
  stage: string;
  agent: string;
  status: "ok" | "warning" | "fallback" | "error";
  latency_ms: number;
  summary: string;
}

export const PrivacyRedactionSchema = z.object({
  label: z.enum(["license_plate", "face", "house_number"]),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
});

export type PrivacyRedaction = z.infer<typeof PrivacyRedactionSchema>;

export const VisionOutputSchema = z.object({
  defect_category: z.string(),
  asset_type: z.string(),
  severity: SeveritySchema,
  title: z.string(),
  summary: z.string(),
  visual_evidence: z.string(),
  hazard_indicators: z.array(z.string()),
  defect_bbox: z
    .tuple([z.number(), z.number(), z.number(), z.number()])
    .nullable(),
  privacy_redactions: z.array(PrivacyRedactionSchema).optional().default([]),
  vision_confidence: z.number().min(0).max(1),
  emergency_warning: z.boolean(),
  emergency_message: z.string().nullable(),
});

export type VisionOutput = z.infer<typeof VisionOutputSchema>;

export interface ResolutionAiVerdict {
  same_location: boolean;
  defect_resolved: boolean;
  confidence: number;
  summary: string;
  flagged_mismatch: boolean;
}

export interface CitedClause {
  code_ref: string;
  title: string;
  excerpt: string;
  similarity: number;
  entity_type: string;
  jurisdiction_name: string;
}

export const CompetingJurisdictionSchema = z.object({
  entity_name: z.string(),
  entity_type: EntityTypeSchema,
  contact_channel: DispatchChannelSchema,
  contact_endpoint: z.string(),
  spatial_evidence: z.string(),
  policy_basis: z.string(),
  rationale: z.string(),
});

export type CompetingJurisdiction = z.infer<typeof CompetingJurisdictionSchema>;

export const PolicyRoutingOutputSchema = z.object({
  routed_entity_name: z.string(),
  routed_entity_type: EntityTypeSchema,
  contact_channel: DispatchChannelSchema,
  contact_endpoint: z.string(),
  open311_jurisdiction_id: z.string().nullable(),
  routing_reason: z.string(),
  cited_code_refs: z.array(z.string()),
  routing_confidence: z.number().min(0).max(1),
  competing_jurisdictions: z.array(CompetingJurisdictionSchema),
});

export type PolicyRoutingOutput = z.infer<typeof PolicyRoutingOutputSchema>;

export interface Open311Payload {
  jurisdiction_id: string;
  service_code: string;
  service_name: string;
  lat: number;
  long: number;
  address_string: string;
  description: string;
  severity: Severity;
  cited_ordinance: string;
  media_attached: boolean;
}

export interface HoaEmailPayload {
  to: string;
  subject: string;
  body: string;
  ccr_citations: string[];
  priority: Severity;
}

export interface UtilityDotPayload {
  recipient: string;
  agency_type: string;
  route_or_corridor: string;
  asset_type: string;
  hazard_level: Severity;
  coordinates: { lat: number; lng: number };
  cited_authority: string;
  incident_summary: string;
  recommended_action: string;
}

export type DispatchPayload =
  | Open311Payload
  | HoaEmailPayload
  | UtilityDotPayload;

export interface DuplicateMatch {
  id: string;
  ticket_code: string;
  title: string;
  description?: string;
  photo_data_url?: string | null;
  address: string;
  status: string;
  severity: Severity;
  routed_entity_name: string;
  upvotes: number;
  distance_m: number;
  similarity: number;
  created_at: string;
}

export interface DynamicThresholdSummary {
  threshold: number;
  areaPopulation: number;
  areaLabel: string;
  populationSource: string;
  densityPerSqMi: number | null;
  perCapitaRate: string;
  basisSummary: string;
}

export interface TriageResult {
  address: string;
  lat: number;
  lng: number;
  spatial_matches: SpatialMatch[];
  geocoder_context: string | null;
  edge_ambiguity: boolean;
  edge_ambiguity_detail: string | null;
  vision: VisionOutput;
  routed_entity_name: string;
  routed_entity_type: EntityType;
  contact_channel: DispatchChannel;
  contact_endpoint: string;
  open311_jurisdiction_id: string | null;
  routing_reason: string;
  cited_clauses: CitedClause[];
  competing_jurisdictions: CompetingJurisdiction[];
  routing_confidence: number;
  overall_confidence: number;
  needs_verification: boolean;
  verification_reason: string | null;
  dispatch_format: DispatchChannel;
  dispatch_payload: DispatchPayload;
  duplicates: DuplicateMatch[];
  dynamic_threshold?: DynamicThresholdSummary;
  embedding: number[];
  agent_trace: AgentTraceStep[];
}

export interface EvidencePhotoEntry {
  added_at: string;
  note: string;
  photo_data_url: string | null;
}

export interface TicketRecord {
  id: string;
  ticket_code: string;
  status: TicketStatus;
  title: string;
  description: string;
  photo_data_url: string | null;
  evidence_photos: EvidencePhotoEntry[];
  address: string;
  lat: number;
  lng: number;
  defect_category: string;
  asset_type: string;
  severity: Severity;
  confidence: number;
  routed_entity_name: string;
  routed_entity_type: EntityType;
  routing_reason: string;
  cited_clauses: CitedClause[];
  competing_jurisdictions: CompetingJurisdiction[];
  verification_reason: string | null;
  dispatch_format: DispatchChannel;
  dispatch_payload: DispatchPayload;
  spatial_matches: SpatialMatch[];
  agent_trace: AgentTraceStep[];
  upvotes: number;
  confirmation_threshold?: number;
  area_population?: number | null;
  area_population_label?: string | null;
  per_capita_basis?: string | null;
  distance_miles?: number;
  confirmed_by_me?: boolean;
  is_sample_demo: boolean;
  jurisdiction_key?: string | null;
  reporter_email?: string | null;
  reporter_verified?: boolean;
  privacy_redacted?: boolean;
  redaction_count?: number;
  resolution_note?: string | null;
  resolution_photo_data_url?: string | null;
  resolution_ai_verdict?: ResolutionAiVerdict | null;
  updated_by?: string | null;
  updated_at?: string | null;
  created_at: string;
}

export interface DispatchLogRecord {
  id: string;
  ticket_id: string;
  channel: DispatchChannel;
  recipient: string;
  delivery_mode: "brevo_live" | "resend_live" | "simulated_outbox";
  status: string;
  payload: DispatchPayload;
  external_id: string | null;
  sent_at: string;
  ticket?: Pick<
    TicketRecord,
    "ticket_code" | "title" | "address" | "severity" | "routed_entity_name" | "routed_entity_type" | "status"
  >;
}

export interface HealthStatus {
  supabaseConfigured: boolean;
  postgisReady: boolean;
  boundaryCount: number;
  policyCount: number;
  geminiConfigured: boolean;
  aiGatewayConfigured: boolean;
  brevoKeyPresent: boolean;
  brevoConfigured: boolean;
  resendConfigured: boolean;
  missingVars: string[];
  setupNotes: string[];
}

export function deriveJurisdictionKey(
  entityType: string,
  entityName: string
): string {
  const lower = (entityName || "").toLowerCase();
  if (entityType === "hoa") return "hoa_demo";
  if (entityType === "state_dot") return "gdot";
  if (entityType === "utility") return "utility";
  if (entityType === "city_311" && lower.includes("cumming")) {
    return "city_cumming";
  }
  if (entityType === "county_311" && lower.includes("forsyth")) {
    return "forsyth_county";
  }
  const slug = lower.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return slug || "local";
}

export function estimateRepairCostRange(
  defectCategory: string,
  severity: string
): { min: number; max: number; label: string } {
  const cat = (defectCategory || "").toLowerCase();
  let base: [number, number] = [350, 850];
  if (cat.includes("guardrail") || cat.includes("barrier")) {
    base = [1800, 3600];
  } else if (cat.includes("gate")) {
    base = [950, 2200];
  } else if (cat.includes("drain") || cat.includes("storm") || cat.includes("culvert")) {
    base = [1200, 2800];
  } else if (cat.includes("pothole") || cat.includes("pavement") || cat.includes("asphalt")) {
    base = [280, 650];
  } else if (cat.includes("light") || cat.includes("pole") || cat.includes("power") || cat.includes("wire")) {
    base = [650, 1600];
  } else if (cat.includes("sidewalk") || cat.includes("curb") || cat.includes("ada")) {
    base = [900, 2100];
  } else if (cat.includes("sign") || cat.includes("tree") || cat.includes("brush")) {
    base = [220, 550];
  } else if (cat.includes("mailbox")) {
    base = [300, 750];
  }

  const mult = severity === "safety_hazard" ? 1.25 : severity === "cosmetic" ? 0.6 : 1;
  const min = Math.round((base[0] * mult) / 50) * 50;
  const max = Math.round((base[1] * mult) / 50) * 50;
  return {
    min,
    max,
    label: `$${min.toLocaleString()} - $${max.toLocaleString()}`,
  };
}

export function formatEntityTypeLabel(entityType: string): string {
  switch (entityType) {
    case "city_311":
      return "City 311";
    case "county_311":
      return "County 311";
    case "hoa":
      return "HOA / Private";
    case "state_dot":
      return "State DOT";
    case "utility":
      return "Utility";
    default:
      return entityType;
  }
}

export function formatChannelLabel(channel: string): string {
  switch (channel) {
    case "open311_json":
      return "Open311 GeoReport v2 JSON";
    case "hoa_ccr_email":
      return "CC&R-Cited HOA Email";
    case "utility_dot_report":
      return "GDOT / Utility Report";
    default:
      return channel;
  }
}

export function formatSeverityLabel(severity: string): string {
  switch (severity) {
    case "safety_hazard":
      return "Safety Hazard";
    case "urgent":
      return "Urgent";
    case "standard":
      return "Standard";
    case "cosmetic":
      return "Cosmetic";
    default:
      return severity;
  }
}

export function formatStatusLabel(status: string): string {
  switch (status) {
    case "pending_confirmations":
      return "Needs confirmations";
    case "needs_verification":
      return "Needs review";
    case "in_progress":
      return "In progress";
    case "dispatched":
      return "Sent";
    case "acknowledged":
      return "Acknowledged";
    case "resolved":
      return "Resolved";
    default:
      return status.replace(/_/g, " ");
  }
}
