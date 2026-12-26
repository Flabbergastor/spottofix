/**
 * Embeds and upserts CivicRoute's Georgia municipal ordinances, GDOT rules,
 * utility tariffs, and demonstration HOA CC&R clauses into Supabase pgvector.
 *
 * Usage: npx tsx scripts/seed-policies.ts
 * Requires NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GEMINI_API_KEY in .env.local
 */
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import * as fs from "node:fs";
import * as path from "node:path";

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    const val = line.slice(eqIndex + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const geminiKey = process.env.GEMINI_API_KEY;

if (!supabaseUrl || !serviceKey || !geminiKey) {
  console.error(
    "Missing required environment variables. Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and GEMINI_API_KEY in .env.local."
  );
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey: geminiKey });
const supabase = createClient(supabaseUrl, serviceKey);

const POLICY_CORPUS = [
  {
    entity_type: "city_311",
    jurisdiction_name: "City of Cumming Public Works",
    code_ref: "CUMMING-CODE-26-42",
    title: "Municipal Roadway Surface & Pothole Repair",
    content:
      "The City of Cumming Public Works Department maintains paved travel lanes, asphalt patching, pothole repair, and road sub-base failures located on dedicated municipal streets inside City limits, excluding Georgia DOT state routes.",
  },
  {
    entity_type: "city_311",
    jurisdiction_name: "City of Cumming Public Works",
    code_ref: "CUMMING-CODE-26-85",
    title: "City Sidewalks, Curbs & Traffic Signs",
    content:
      "Damaged concrete sidewalks, displaced municipal curbs, obstructed stop signs, faded crosswalk striping, and downed street-name signs within City of Cumming right-of-way are assigned to City Public Works via 311.",
  },
  {
    entity_type: "city_311",
    jurisdiction_name: "City of Cumming Public Works",
    code_ref: "CUMMING-CODE-102-14",
    title: "Municipal Water Mains & Valve Covers",
    content:
      "Water main leaks, sunken meter boxes, missing manhole covers, and standing water from pressurized public lines inside City of Cumming utility corridors fall under City Utilities maintenance.",
  },
  {
    entity_type: "county_311",
    jurisdiction_name: "Forsyth County Roads & Stormwater",
    code_ref: "FORSYTH-UDC-18-4-2",
    title: "Unincorporated County Road Maintenance",
    content:
      "Forsyth County Department of Engineering maintains county-accepted roads outside City of Cumming limits and outside private gated HOA subdivisions, covering potholes, edge cracking, shoulder washouts, and fallen tree debris in the public lane.",
  },
  {
    entity_type: "county_311",
    jurisdiction_name: "Forsyth County Roads & Stormwater",
    code_ref: "FORSYTH-UDC-34-182",
    title: "Stormwater Inlets, Catch Basins & Culverts",
    content:
      "Collapsed storm drain grates, blocked catch basins, sinkholes around concrete pipe culverts, and roadside drainage flooding along county rights-of-way are handled by Forsyth County Stormwater Division. Curb inlets straddling a private apron require field easement verification.",
  },
  {
    entity_type: "state_dot",
    jurisdiction_name: "GDOT District 1 (GA-400 / US-19 Corridor)",
    code_ref: "OCGA-32-2-2",
    title: "State Highway System Pavement & Guardrail Authority",
    content:
      "The Georgia Department of Transportation (GDOT) holds exclusive maintenance authority over state highway corridors including GA-400, US-19, on/off ramps, concrete bridge decks, medians, and damaged galvanized steel guardrails.",
  },
  {
    entity_type: "state_dot",
    jurisdiction_name: "GDOT District 1 (SR-20 Corridor)",
    code_ref: "OCGA-32-6-50",
    title: "State Route Signage, Signals & High-Mast Lighting",
    content:
      "GDOT District 1 manages leaning aluminum highway light poles, overhead guide signs, interstate ramp debris, and traffic signal malfunctions along SR-20, GA-400, and intersecting state-route rights-of-way.",
  },
  {
    entity_type: "utility",
    jurisdiction_name: "Sawnee EMC Electric Distribution",
    code_ref: "SAWNEE-TARIFF-4-3",
    title: "Electric Distribution Poles, Lines & Security Lights",
    content:
      "Sawnee EMC owns and repairs wood electric utility poles, leaning transformers, low-hanging overhead distribution conductors, guy wires, and utility-owned dusk-to-dawn streetlights throughout Forsyth County service territory. Downed energized lines constitute an immediate life-safety emergency.",
  },
  {
    entity_type: "utility",
    jurisdiction_name: "Georgia Power",
    code_ref: "GAPOWER-TARIFF-6-1",
    title: "Metro Atlanta Streetlights & Power Equipment",
    content:
      "Georgia Power maintains utility poles, pad-mounted green transformer boxes, overhead service drops, and leased cobra-head streetlights within Metro Atlanta service areas. Outages require pole tag number when visible.",
  },
  {
    entity_type: "city_311",
    jurisdiction_name: "City of Atlanta ATL311",
    code_ref: "ATL-CODE-138-64",
    title: "ATL311 Public Right-of-Way & Surface Repair",
    content:
      "City of Atlanta Department of Transportation repairs potholes, broken sidewalks, ADA curb ramps, and municipal street signs inside Atlanta city limits through the ATL311 Open311 intake system.",
  },
  {
    entity_type: "hoa",
    jurisdiction_name: "Vickery Community HOA (Demo Zone)",
    code_ref: "VICKERY-CCR-ART7-SEC4",
    title: "Private Access Gates & Cluster Mailboxes",
    content:
      "Under the Vickery Community demonstration CC&Rs (Article VII, Section 4), the Association is solely responsible for repair and upkeep of private vehicle entry gate arms, hinge brackets, keypad pedestals, brick entrance monuments, and shared cluster mailbox kiosks.",
  },
  {
    entity_type: "hoa",
    jurisdiction_name: "Vickery Community HOA (Demo Zone)",
    code_ref: "VICKERY-CCR-ART7-SEC7",
    title: "Private Cul-de-Sac Paving & Common Landscaping",
    content:
      "Under the Vickery Community demonstration CC&Rs (Article VII, Section 7), interior private alleyways, cul-de-sac asphalt not dedicated to Forsyth County, irrigation leaks, and overgrown common-area shrubs are maintained by HOA management rather than county 311.",
  },
  {
    entity_type: "hoa",
    jurisdiction_name: "Windermere Neighborhood HOA (Demo Zone)",
    code_ref: "WINDERMERE-CCR-ART6-SEC2",
    title: "Private Amenities, Fences & Decorative Lamps",
    content:
      "Under the Windermere demonstration CC&Rs (Article VI, Section 2), decorative neighborhood post lamps, pool house gates, private walking trails, perimeter fencing, and entrance signage fall under HOA Board maintenance.",
  },
  {
    entity_type: "county_311",
    jurisdiction_name: "Boundary Easement Review",
    code_ref: "CIVICROUTE-EDGE-1",
    title: "Curb-Edge Apron & Shared Drainage Boundary Guidance",
    content:
      "When a damaged curb, storm drain grate, or entrance apron lies within 15 meters of the border between a private HOA subdivision and a public City or County right-of-way, automated dispatch pauses for human-in-the-loop verification against the recorded plat easement.",
  },
] as const;

async function main() {
  console.log(`Embedding ${POLICY_CORPUS.length} policy documents with gemini-embedding-001 (768 dims)...`);

  for (const doc of POLICY_CORPUS) {
    const text = `${doc.code_ref} | ${doc.jurisdiction_name} | ${doc.title}\n${doc.content}`;
    const res = await ai.models.embedContent({
      model: "gemini-embedding-001",
      contents: text,
      config: {
        outputDimensionality: 768,
      },
    });

    const values = res.embeddings?.[0]?.values;
    if (!values || values.length !== 768) {
      throw new Error(`Unexpected embedding length for ${doc.code_ref}: ${values?.length}`);
    }

    const { error } = await supabase.from("policy_documents").upsert(
      {
        entity_type: doc.entity_type,
        jurisdiction_name: doc.jurisdiction_name,
        code_ref: doc.code_ref,
        title: doc.title,
        content: doc.content,
        embedding: `[${values.join(",")}]`,
      },
      { onConflict: "code_ref" }
    );

    if (error) {
      throw new Error(`Failed to upsert ${doc.code_ref}: ${error.message}`);
    }

    console.log(`  Upserted ${doc.code_ref} (${doc.entity_type})`);
  }

  console.log("Done seeding policy_documents.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
