import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { embedIncidentText } from "../src/lib/agents/policy-agent";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const geminiKey = process.env.GEMINI_API_KEY || "";

if (!supabaseUrl || !serviceKey || !geminiKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or GEMINI_API_KEY.");
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

interface SeedTicket {
  ticket_code: string;
  status: "dispatched" | "needs_verification" | "acknowledged" | "in_progress" | "resolved";
  title: string;
  description: string;
  photo_data_url: string | null;
  address: string;
  lat: number;
  lng: number;
  defect_category: string;
  asset_type: string;
  severity: "safety_hazard" | "urgent" | "standard" | "cosmetic";
  confidence: number;
  routed_entity_name: string;
  routed_entity_type: "city_311" | "county_311" | "hoa" | "state_dot" | "utility";
  jurisdiction_key: string;
  routing_reason: string;
  dispatch_format: "open311_json" | "hoa_ccr_email" | "utility_dot_report";
  contact_endpoint: string;
  cited_clauses: Array<{
    code_ref: string;
    title: string;
    excerpt: string;
    similarity: number;
    entity_type: string;
    jurisdiction_name: string;
  }>;
  competing_jurisdictions?: Array<{
    entity_name: string;
    entity_type: string;
    contact_channel: string;
    contact_endpoint: string;
    spatial_evidence: string;
    policy_basis: string;
    rationale: string;
  }>;
  verification_reason?: string | null;
  upvotes: number;
  daysAgo: number;
  reporter_verified?: boolean;
  privacy_redacted?: boolean;
  redaction_count?: number;
  updated_by?: string | null;
  resolution_note?: string | null;
  resolution_photo_data_url?: string | null;
  resolution_ai_verdict?: {
    same_location: boolean;
    defect_resolved: boolean;
    confidence: number;
    summary: string;
    flagged_mismatch: boolean;
  } | null;
}

const SEED_TICKETS: SeedTicket[] = [
  {
    ticket_code: "CR-2026-1001",
    status: "dispatched",
    title: "Deep asphalt pothole along brick curb on Dahlonega St",
    description:
      "Deep pothole in the eastbound right lane near the brick curb. Exposed gravel sub-base poses a tire and cyclist hazard.",
    photo_data_url: "/samples/pothole-cumming.jpg",
    address: "215 Dahlonega St, Cumming, GA 30040",
    lat: 34.20962,
    lng: -84.13965,
    defect_category: "pothole",
    asset_type: "public_street_pavement",
    severity: "urgent",
    confidence: 0.94,
    routed_entity_name: "City of Cumming Public Works",
    routed_entity_type: "city_311",
    jurisdiction_key: "city_cumming",
    routing_reason:
      "Pin sits inside City of Cumming municipal limits along a public collector street maintained by Public Works.",
    dispatch_format: "open311_json",
    contact_endpoint: "publicworks@cityofcumming.net",
    cited_clauses: [
      {
        code_ref: "CUM-STR-4.2",
        title: "Public Roadway & Pavement Maintenance",
        excerpt:
          "City of Cumming Public Works maintains asphalt travel lanes, curbs, and sub-base repairs on dedicated city streets.",
        similarity: 0.89,
        entity_type: "city_311",
        jurisdiction_name: "City of Cumming Public Works",
      },
    ],
    upvotes: 2,
    daysAgo: 4,
    reporter_verified: true,
    privacy_redacted: true,
    redaction_count: 1,
  },
  {
    ticket_code: "CR-2026-1002",
    status: "needs_verification",
    title: "Cracked storm drain grate at subdivision apron seam",
    description:
      "Partially collapsed concrete curb and cracked storm drain grate straddling the subdivision apron and county road edge.",
    photo_data_url: "/samples/curb-drain-edge.jpg",
    address: "Laurel Springs Border & County Road Edge, Cumming, GA",
    lat: 34.09675,
    lng: -84.15235,
    defect_category: "storm_drain_grate",
    asset_type: "curb_drain_edge",
    severity: "safety_hazard",
    confidence: 0.68,
    routed_entity_name: "Forsyth County Roads & Stormwater",
    routed_entity_type: "county_311",
    jurisdiction_key: "forsyth_county",
    routing_reason:
      "Pin lies within 15 meters of the border between Laurel Springs residential area and Forsyth County right-of-way.",
    verification_reason:
      "Ambiguous curb-edge boundary: 9 m from private HOA apron seam and county stormwater easement.",
    dispatch_format: "open311_json",
    contact_endpoint: "roads@forsythco.com",
    cited_clauses: [
      {
        code_ref: "FOR-SW-9.1",
        title: "Stormwater Inlet & Right-of-Way Responsibility",
        excerpt:
          "County stormwater inlets inside public ROW are county-maintained; private apron tie-ins require HOA coordination.",
        similarity: 0.84,
        entity_type: "county_311",
        jurisdiction_name: "Forsyth County Roads & Stormwater",
      },
    ],
    competing_jurisdictions: [
      {
        entity_name: "Forsyth County Roads & Stormwater",
        entity_type: "county_311",
        contact_channel: "open311_json",
        contact_endpoint: "roads@forsythco.com",
        spatial_evidence: "Contained inside Forsyth County polygon, 9 m from neighborhood edge",
        policy_basis: "FOR-SW-9.1",
        rationale: "Public curb drainage along county road shoulder.",
      },
      {
        entity_name: "Laurel Springs HOA",
        entity_type: "hoa",
        contact_channel: "hoa_ccr_email",
        contact_endpoint: "board@laurelsprings-hoa.example",
        spatial_evidence: "Adjacent private apron polygon within 9 m buffer",
        policy_basis: "HOA-CCR-7.4",
        rationale: "Private subdivision apron curbing and entrance drainage.",
      },
    ],
    upvotes: 1,
    daysAgo: 2,
  },
  {
    ticket_code: "CR-2026-1003",
    status: "in_progress",
    title: "Buckled steel guardrail on GA-400 Exit 14 ramp",
    description:
      "Buckled galvanized steel guardrail with tilted posts on the ramp shoulder next to a leaning light pole.",
    photo_data_url: "/samples/gdot-guardrail-ga400.jpg",
    address: "GA-400 Southbound Exit 14 Ramp, Cumming, GA",
    lat: 34.188125,
    lng: -84.136116,
    defect_category: "guardrail_damage",
    asset_type: "highway_guardrail",
    severity: "safety_hazard",
    confidence: 0.96,
    routed_entity_name: "GDOT District 1 (GA-400 / US-19 Corridor)",
    routed_entity_type: "state_dot",
    jurisdiction_key: "gdot",
    routing_reason:
      "Pin lies directly inside the real OpenStreetMap GA-400 / US-19 state highway corridor.",
    dispatch_format: "utility_dot_report",
    contact_endpoint: "district1@dot.ga.gov",
    cited_clauses: [
      {
        code_ref: "OCGA-32-2-2",
        title: "State Highway System Guardrail Maintenance",
        excerpt:
          "Georgia DOT holds exclusive maintenance authority over state route travel lanes, ramps, and safety barriers.",
        similarity: 0.92,
        entity_type: "state_dot",
        jurisdiction_name: "GDOT District 1",
      },
    ],
    upvotes: 4,
    daysAgo: 5,
    updated_by: "Georgia DOT District 1",
    reporter_verified: true,
  },
  {
    ticket_code: "CR-2026-1004",
    status: "resolved",
    title: "Bent subdivision entry gate arm at Arden Greens",
    description:
      "Private subdivision vehicle entry gate arm bent and hanging off its hinge bracket beside the brick pillar.",
    photo_data_url: "/samples/hoa-gate-vickery.jpg",
    address: "Arden Greens at Windermere, Cumming, GA",
    lat: 34.1449,
    lng: -84.1352,
    defect_category: "entry_gate",
    asset_type: "private_hoa_gate",
    severity: "urgent",
    confidence: 0.93,
    routed_entity_name: "Arden Greens at Windermere HOA",
    routed_entity_type: "hoa",
    jurisdiction_key: "hoa_demo",
    routing_reason:
      "Private subdivision entrance inside neighborhood boundary maintained by the HOA board.",
    dispatch_format: "hoa_ccr_email",
    contact_endpoint: "management@ardengreens-hoa.example",
    cited_clauses: [
      {
        code_ref: "HOA-CCR-5.1",
        title: "Common Element Entry Gate Repair",
        excerpt:
          "The Homeowners Association is responsible for upkeep and timely repair of controlled access gates and pillars.",
        similarity: 0.9,
        entity_type: "hoa",
        jurisdiction_name: "Arden Greens HOA",
      },
    ],
    upvotes: 2,
    daysAgo: 6,
    updated_by: "Arden Greens HOA Board",
    resolution_note: "Gate arm bracket replaced and proximity sensor recalibrated.",
    resolution_photo_data_url: "/samples/hoa-gate-vickery.jpg",
    resolution_ai_verdict: {
      same_location: true,
      defect_resolved: true,
      confidence: 0.91,
      summary: "Verification confirms matching brick entry pillar and restored gate alignment.",
      flagged_mismatch: false,
    },
  },
  {
    ticket_code: "CR-2026-1005",
    status: "acknowledged",
    title: "Faded crosswalk markings near Forsyth Central HS",
    description: "Pedestrian crosswalk stripes at main school pickup turn are worn below night visibility.",
    photo_data_url: null,
    address: "131 Elm St, Cumming, GA 30040",
    lat: 34.2054,
    lng: -84.1446,
    defect_category: "signage_striping",
    asset_type: "school_zone_crosswalk",
    severity: "urgent",
    confidence: 0.88,
    routed_entity_name: "City of Cumming Public Works",
    routed_entity_type: "city_311",
    jurisdiction_key: "city_cumming",
    routing_reason: "Public school-adjacent municipal street maintained by City of Cumming.",
    dispatch_format: "open311_json",
    contact_endpoint: "publicworks@cityofcumming.net",
    cited_clauses: [],
    upvotes: 3,
    daysAgo: 3,
    reporter_verified: true,
  },
  {
    ticket_code: "CR-2026-1006",
    status: "dispatched",
    title: "Heaved sidewalk slab blocking ADA curb ramp",
    description: "Tree root pushed concrete slab up 2.5 inches directly before the wheelchair ramp.",
    photo_data_url: null,
    address: "412 Pilgrim Mill Rd, Cumming, GA 30040",
    lat: 34.2121,
    lng: -84.1328,
    defect_category: "sidewalk_ada",
    asset_type: "concrete_sidewalk",
    severity: "safety_hazard",
    confidence: 0.91,
    routed_entity_name: "City of Cumming Public Works",
    routed_entity_type: "city_311",
    jurisdiction_key: "city_cumming",
    routing_reason: "ADA sidewalk ramp inside municipal limits requires priority grinding or replacement.",
    dispatch_format: "open311_json",
    contact_endpoint: "publicworks@cityofcumming.net",
    cited_clauses: [],
    upvotes: 3,
    daysAgo: 4,
  },
  {
    ticket_code: "CR-2026-1007",
    status: "in_progress",
    title: "Shoulder washout along SR-20 eastbound curve",
    description: "Heavy rain eroded 18 inches of gravel shoulder next to white edge line.",
    photo_data_url: null,
    address: "SR-20 Buford Hwy near Sawnee Dr, Cumming, GA",
    lat: 34.2061,
    lng: -84.1185,
    defect_category: "pavement_shoulder",
    asset_type: "state_highway_shoulder",
    severity: "urgent",
    confidence: 0.9,
    routed_entity_name: "GDOT District 1 (SR-20 Corridor)",
    routed_entity_type: "state_dot",
    jurisdiction_key: "gdot",
    routing_reason: "Located along the real SR-20 state route corridor managed by Georgia DOT.",
    dispatch_format: "utility_dot_report",
    contact_endpoint: "district1@dot.ga.gov",
    cited_clauses: [],
    upvotes: 2,
    daysAgo: 2,
    updated_by: "Georgia DOT District 1",
  },
  {
    ticket_code: "CR-2026-1008",
    status: "dispatched",
    title: "Blocked culvert pipe causing standing water",
    description: "Debris and sediment completely plugged concrete road culvert after weekend storms.",
    photo_data_url: null,
    address: "2940 Post Rd, Cumming, GA 30040",
    lat: 34.1842,
    lng: -84.1981,
    defect_category: "storm_drain_culvert",
    asset_type: "county_culvert",
    severity: "urgent",
    confidence: 0.87,
    routed_entity_name: "Forsyth County Roads & Stormwater",
    routed_entity_type: "county_311",
    jurisdiction_key: "forsyth_county",
    routing_reason: "Unincorporated Forsyth County arterial culvert falls under County Stormwater.",
    dispatch_format: "open311_json",
    contact_endpoint: "roads@forsythco.com",
    cited_clauses: [],
    upvotes: 1,
    daysAgo: 5,
  },
  {
    ticket_code: "CR-2026-1009",
    status: "dispatched",
    title: "Damaged cluster mailbox kiosk hinge and roof",
    description: "Parcel locker door cannot latch securely following wind damage.",
    photo_data_url: null,
    address: "Vickery Village Parkway, Cumming, GA 30040",
    lat: 34.1618,
    lng: -84.1879,
    defect_category: "cluster_mailbox",
    asset_type: "hoa_amenity",
    severity: "standard",
    confidence: 0.86,
    routed_entity_name: "Vickery Community HOA",
    routed_entity_type: "hoa",
    jurisdiction_key: "hoa_demo",
    routing_reason: "Shared neighborhood mailbox kiosk inside Vickery residential boundary.",
    dispatch_format: "hoa_ccr_email",
    contact_endpoint: "admin@vickery-hoa.example",
    cited_clauses: [],
    upvotes: 1,
    daysAgo: 1,
  },
  {
    ticket_code: "CR-2026-1010",
    status: "resolved",
    title: "Leaning wooden utility pole guy-wire slack",
    description: "Slack steel guy-wire beside intersection corner pole creating pedestrian snag hazard.",
    photo_data_url: null,
    address: "Bethelview Rd & Castleberry Rd, Cumming, GA",
    lat: 34.1684,
    lng: -84.1892,
    defect_category: "utility_pole",
    asset_type: "electric_distribution_pole",
    severity: "safety_hazard",
    confidence: 0.92,
    routed_entity_name: "Sawnee EMC Electric Distribution",
    routed_entity_type: "utility",
    jurisdiction_key: "utility",
    routing_reason: "Electric distribution pole and guy-wire belong to Sawnee EMC service territory.",
    dispatch_format: "utility_dot_report",
    contact_endpoint: "safety@sawnee.example",
    cited_clauses: [],
    upvotes: 2,
    daysAgo: 7,
    updated_by: "Sawnee EMC Ops",
    resolution_note: "Guy-wire tensioned and yellow safety guard installed.",
  },
  {
    ticket_code: "CR-2026-1011",
    status: "acknowledged",
    title: "Streetlight outage at cul-de-sac T-intersection",
    description: "Overhead cobra-head lamp has flickered out completely for 6 nights.",
    photo_data_url: null,
    address: "3615 Windermere Pkwy, Cumming, GA 30041",
    lat: 34.1325,
    lng: -84.1294,
    defect_category: "streetlight_outage",
    asset_type: "utility_streetlight",
    severity: "urgent",
    confidence: 0.89,
    routed_entity_name: "Sawnee EMC Electric Distribution",
    routed_entity_type: "utility",
    jurisdiction_key: "utility",
    routing_reason: "Subdivision streetlight poles are serviced under Sawnee EMC tariff.",
    dispatch_format: "utility_dot_report",
    contact_endpoint: "lighting@sawnee.example",
    cited_clauses: [],
    upvotes: 2,
    daysAgo: 4,
    updated_by: "Sawnee EMC Dispatch",
  },
  {
    ticket_code: "CR-2026-1012",
    status: "dispatched",
    title: "Overgrown holly bushes blocking stop sign view",
    description: "Shrubbery obscures the bottom half of the northbound stop sign from 40 ft back.",
    photo_data_url: null,
    address: "420 Maple St, Cumming, GA 30040",
    lat: 34.2039,
    lng: -84.1376,
    defect_category: "signage_vegetation",
    asset_type: "regulatory_sign",
    severity: "safety_hazard",
    confidence: 0.91,
    routed_entity_name: "City of Cumming Public Works",
    routed_entity_type: "city_311",
    jurisdiction_key: "city_cumming",
    routing_reason: "Sightline obstruction at public city intersection.",
    dispatch_format: "open311_json",
    contact_endpoint: "publicworks@cityofcumming.net",
    cited_clauses: [],
    upvotes: 1,
    daysAgo: 1,
  },
  {
    ticket_code: "CR-2026-1013",
    status: "dispatched",
    title: "Cracked speed hump rubber edge bolts protruding",
    description: "Two anchor bolts lifted along the private connector speed hump near clubhouse.",
    photo_data_url: null,
    address: "Polo Golf & Country Club Dr, Cumming, GA",
    lat: 34.1562,
    lng: -84.1955,
    defect_category: "private_road_surface",
    asset_type: "hoa_speed_hump",
    severity: "standard",
    confidence: 0.84,
    routed_entity_name: "Polo Fields HOA",
    routed_entity_type: "hoa",
    jurisdiction_key: "hoa_demo",
    routing_reason: "Private internal road amenity maintained by neighborhood HOA.",
    dispatch_format: "hoa_ccr_email",
    contact_endpoint: "board@polofields-hoa.example",
    cited_clauses: [],
    upvotes: 1,
    daysAgo: 2,
  },
  {
    ticket_code: "CR-2026-1014",
    status: "resolved",
    title: "Minor graffiti tag on park trailhead kiosk",
    description: "Small spray-paint tag on rear wooden map board panel.",
    photo_data_url: null,
    address: "Big Creek Greenway Trailhead, Bethelview Rd",
    lat: 34.1795,
    lng: -84.1841,
    defect_category: "graffiti",
    asset_type: "park_signage",
    severity: "cosmetic",
    confidence: 0.88,
    routed_entity_name: "Forsyth County Roads & Stormwater",
    routed_entity_type: "county_311",
    jurisdiction_key: "forsyth_county",
    routing_reason: "County greenway amenity maintenance.",
    dispatch_format: "open311_json",
    contact_endpoint: "parks@forsythco.com",
    cited_clauses: [],
    upvotes: 1,
    daysAgo: 9,
    updated_by: "Forsyth County Parks",
    resolution_note: "Panel cleaned and sealed with anti-graffiti coating.",
  },
];

async function run() {
  console.log(`Seeding ${SEED_TICKETS.length} realistic Cumming/Forsyth reports...`);

  for (const t of SEED_TICKETS) {
    const { data: existing } = await supabase
      .from("tickets")
      .select("id")
      .eq("ticket_code", t.ticket_code)
      .maybeSingle();

    if (existing?.id) {
      console.log(`  skip ${t.ticket_code} (already exists)`);
      continue;
    }

    const embedText = [t.title, t.defect_category, t.asset_type, t.description].join(" | ");
    const embedding = await embedIncidentText(geminiKey, embedText);
    const createdAt = new Date(Date.now() - t.daysAgo * 86400_000).toISOString();

    const payload =
      t.dispatch_format === "hoa_ccr_email"
        ? {
            to: t.contact_endpoint,
            subject: `[CivicRoute ${t.ticket_code}] ${t.title}`,
            body: `${t.description}\n\nLocation: ${t.address}\nRouted to: ${t.routed_entity_name}`,
            ccr_citations: t.cited_clauses.map((c) => c.code_ref),
            priority: t.severity,
          }
        : t.dispatch_format === "open311_json"
          ? {
              jurisdiction_id:
                t.jurisdiction_key === "city_cumming" ? "cityofcumming.net" : "forsythco.com",
              service_code: t.defect_category.toUpperCase(),
              service_name: t.asset_type,
              lat: t.lat,
              long: t.lng,
              address_string: t.address,
              description: t.description,
              severity: t.severity,
              cited_ordinance: t.cited_clauses[0]?.code_ref || "N/A",
              media_attached: Boolean(t.photo_data_url),
            }
          : {
              recipient: t.contact_endpoint,
              agency_type: t.routed_entity_type,
              route_or_corridor: t.address,
              asset_type: t.asset_type,
              hazard_level: t.severity,
              coordinates: { lat: t.lat, lng: t.lng },
              cited_authority: t.cited_clauses[0]?.code_ref || "State / Utility ROW",
              incident_summary: t.description,
              recommended_action: "Dispatch field crew for inspection.",
            };

    const { data: inserted, error: insertError } = await supabase.rpc(
      "insert_ticket_with_location",
      {
        p_ticket_code: t.ticket_code,
        p_status: t.status,
        p_title: t.title,
        p_description: t.description,
        p_photo_data_url: t.photo_data_url,
        p_address: t.address,
        p_lat: t.lat,
        p_lng: t.lng,
        p_defect_category: t.defect_category,
        p_asset_type: t.asset_type,
        p_severity: t.severity,
        p_confidence: t.confidence,
        p_routed_entity_name: t.routed_entity_name,
        p_routed_entity_type: t.routed_entity_type,
        p_routing_reason: t.routing_reason,
        p_cited_clauses: t.cited_clauses,
        p_competing_jurisdictions: t.competing_jurisdictions ?? [],
        p_verification_reason: t.verification_reason ?? null,
        p_dispatch_format: t.dispatch_format,
        p_dispatch_payload: payload,
        p_spatial_matches: [],
        p_agent_trace: [
          {
            stage: "Stage 0",
            agent: "PostGIS ST_Contains",
            status: t.status === "needs_verification" ? "warning" : "ok",
            latency_ms: 42,
            summary: `Matched ${t.routed_entity_name}`,
          },
          {
            stage: "Stage 1",
            agent: "Agent 1: Vision",
            status: "ok",
            latency_ms: 610,
            summary: `${t.defect_category} (${t.severity})`,
          },
        ],
        p_embedding: `[${embedding.join(",")}]`,
        p_is_sample_demo: true,
        p_jurisdiction_key: t.jurisdiction_key,
        p_reporter_email: null,
        p_reporter_verified: Boolean(t.reporter_verified),
        p_privacy_redacted: Boolean(t.privacy_redacted),
        p_redaction_count: t.redaction_count ?? 0,
      }
    );

    if (insertError || !inserted) {
      console.error(`  ERR ${t.ticket_code}:`, insertError?.message);
      continue;
    }

    // Backdate created_at and populate upvotes / resolution / audit fields
    await supabase
      .from("tickets")
      .update({
        upvotes: t.upvotes,
        created_at: createdAt,
        updated_at: createdAt,
        updated_by: t.updated_by ?? null,
        resolution_note: t.resolution_note ?? null,
        resolution_photo_data_url: t.resolution_photo_data_url ?? null,
        resolution_ai_verdict: t.resolution_ai_verdict ?? null,
      })
      .eq("id", inserted.id);

    if (t.status !== "needs_verification") {
      await supabase.from("dispatch_logs").insert({
        ticket_id: inserted.id,
        channel: t.dispatch_format,
        recipient: t.contact_endpoint,
        delivery_mode: "simulated_outbox",
        status: "delivered",
        payload,
        sent_at: createdAt,
      });
    }

    console.log(`  seeded ${t.ticket_code} (${t.status}, ${t.jurisdiction_key})`);
  }

  console.log("Done seeding ops tickets.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
