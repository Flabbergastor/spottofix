/**
 * Seeds ~5,000+ official US Census jurisdiction polygons into Supabase PostGIS:
 *   1. All ~3,221 US Counties (US Census Cartographic Boundaries)
 *   2. All ~1,554 US Incorporated Cities with POP100 >= 25,000 (TIGERweb 2020)
 *   3. All ~298 US Census Designated Places with POP100 >= 25,000 (TIGERweb 2020)
 *
 * Preserves existing Forsyth County / Cumming GA hyper-detailed polygons via
 * ON CONFLICT (name) DO NOTHING.
 *
 * Usage:
 *   PGPASSWORD=... NODE_PATH=<dir-with-pg>/node_modules node scripts/seed-us-boundaries.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

const password = process.env.PGPASSWORD;
if (!password) {
  console.error("PGPASSWORD environment variable is required.");
  process.exit(1);
}

const STATE_FIPS_TO_NAME = {
  "01": "Alabama",
  "02": "Alaska",
  "04": "Arizona",
  "05": "Arkansas",
  "06": "California",
  "08": "Colorado",
  "09": "Connecticut",
  "10": "Delaware",
  "11": "District of Columbia",
  "12": "Florida",
  "13": "Georgia",
  "15": "Hawaii",
  "16": "Idaho",
  "17": "Illinois",
  "18": "Indiana",
  "19": "Iowa",
  "20": "Kansas",
  "21": "Kentucky",
  "22": "Louisiana",
  "23": "Maine",
  "24": "Maryland",
  "25": "Massachusetts",
  "26": "Michigan",
  "27": "Minnesota",
  "28": "Mississippi",
  "29": "Missouri",
  "30": "Montana",
  "31": "Nebraska",
  "32": "Nevada",
  "33": "New Hampshire",
  "34": "New Jersey",
  "35": "New Mexico",
  "36": "New York",
  "37": "North Carolina",
  "38": "North Dakota",
  "39": "Ohio",
  "40": "Oklahoma",
  "41": "Oregon",
  "42": "Pennsylvania",
  "44": "Rhode Island",
  "45": "South Carolina",
  "46": "South Dakota",
  "47": "Tennessee",
  "48": "Texas",
  "49": "Utah",
  "50": "Vermont",
  "51": "Virginia",
  "53": "Washington",
  "54": "West Virginia",
  "55": "Wisconsin",
  "56": "Wyoming",
  "60": "American Samoa",
  "66": "Guam",
  "69": "Northern Mariana Islands",
  "72": "Puerto Rico",
  "78": "US Virgin Islands",
};

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

async function fetchJson(url, retries = 3) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "CivicRoute/1.0 (us-boundary-seeder)" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (attempt === retries) throw err;
      console.warn(`  Retry ${attempt}/${retries} for ${url.slice(0, 90)}... (${err.message})`);
      await new Promise((r) => setTimeout(r, 1200 * attempt));
    }
  }
}

async function fetchTigerLayerPaginated(layerId, whereClause, label) {
  const pageSize = 200;
  let offset = 0;
  const all = [];
  while (true) {
    const url =
      `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Census2020/MapServer/${layerId}/query` +
      `?where=${encodeURIComponent(whereClause)}` +
      `&outFields=NAME,BASENAME,STATE,POP100` +
      `&maxAllowableOffset=0.0015&geometryPrecision=4` +
      `&resultOffset=${offset}&resultRecordCount=${pageSize}&orderByFields=POP100+DESC&f=geojson`;

    const json = await fetchJson(url);
    const features = Array.isArray(json?.features) ? json.features : [];
    if (features.length === 0) break;
    all.push(...features);
    console.log(`  [${label}] fetched ${all.length} features (offset=${offset})`);
    if (features.length < pageSize) break;
    offset += pageSize;
  }
  return all;
}

async function insertBatch(client, rows) {
  if (rows.length === 0) return 0;
  const params = [];
  const valueTuples = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const base = i * 8;
    params.push(
      r.name,
      r.entity_type,
      r.priority,
      r.contact_channel,
      r.contact_endpoint,
      r.open311_jurisdiction_id,
      JSON.stringify(r.metadata),
      JSON.stringify(r.geometry)
    );
    valueTuples.push(
      `($${base + 1}::text, $${base + 2}::text, $${base + 3}::integer, $${base + 4}::text, $${base + 5}::text, $${base + 6}::text, false, $${base + 7}::jsonb, ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON($${base + 8}), 4326)), 3)))`
    );
  }

  const sql = `
    WITH candidate (name, entity_type, priority, contact_channel, contact_endpoint, open311_jurisdiction_id, is_demo_seeded, metadata, geom) AS (
      VALUES ${valueTuples.join(",\n")}
    )
    INSERT INTO public.jurisdiction_boundaries (
      name, entity_type, priority, contact_channel, contact_endpoint, open311_jurisdiction_id, is_demo_seeded, metadata, geom
    )
    SELECT name, entity_type, priority, contact_channel, contact_endpoint, open311_jurisdiction_id, is_demo_seeded, metadata, geom
    FROM candidate
    WHERE geom IS NOT NULL AND NOT ST_IsEmpty(geom)
    ON CONFLICT (name) DO NOTHING;
  `;

  const res = await client.query(sql, params);
  return res.rowCount ?? 0;
}

async function seedDataset(client, label, rows, chunkSize = 40) {
  let inserted = 0;
  const seenNames = new Set();
  const deduped = [];
  for (const r of rows) {
    if (!r.name || !r.geometry) continue;
    const key = r.name.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    deduped.push(r);
  }

  for (let i = 0; i < deduped.length; i += chunkSize) {
    const slice = deduped.slice(i, i + chunkSize);
    inserted += await insertBatch(client, slice);
    if ((i + chunkSize) % 400 === 0 || i + chunkSize >= deduped.length) {
      console.log(`  [${label}] processed ${Math.min(i + chunkSize, deduped.length)}/${deduped.length} (+${inserted} inserted)`);
    }
  }
  return inserted;
}

async function main() {
  const client = new Client({
    host: "db.mrduyvqplfxtumirrnds.supabase.co",
    port: 5432,
    database: "postgres",
    user: "postgres",
    password,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 25000,
    query_timeout: 60000,
  });

  await client.connect();
  console.log("Connected to Supabase Postgres.");

  try {
    // Step 1: Apply migration 008
    const migPath = path.resolve("supabase/migrations/008_nationwide_bbox_boundaries.sql");
    if (fs.existsSync(migPath)) {
      console.log("Applying 008_nationwide_bbox_boundaries.sql...");
      await client.query(fs.readFileSync(migPath, "utf8"));
      console.log("Migration 008 applied.");
    }

    // Step 2: Download & seed all US counties
    console.log("Downloading US Census Counties GeoJSON...");
    const countiesJson = await fetchJson(
      "https://raw.githubusercontent.com/plotly/datasets/master/geojson-counties-fips.json"
    );
    const countyRows = [];
    for (const f of countiesJson?.features || []) {
      const p = f.properties || {};
      const stateFips = String(p.STATE || "").padStart(2, "0");
      const countyName = String(p.NAME || "").trim();
      const lsad = String(p.LSAD || "").trim();
      if (!countyName || !f.geometry) continue;
      if (stateFips === "13" && countyName.toLowerCase() === "forsyth") continue;
      const stateName = STATE_FIPS_TO_NAME[stateFips] || "";
      const baseLabel = lsad ? `${countyName} ${lsad}` : countyName;
      const fullName = stateName ? `${baseLabel}, ${stateName}` : baseLabel;
      countyRows.push({
        name: fullName,
        entity_type: "county_311",
        priority: 50,
        contact_channel: "open311_json",
        contact_endpoint: `publicworks@${slugify(fullName)}-gov.example`,
        open311_jurisdiction_id: `${slugify(baseLabel)}.gov`,
        metadata: {
          source: "US Census Cartographic Boundaries",
          region: stateName || "United States",
          state_fips: stateFips,
          county_fips: String(p.COUNTY || ""),
        },
        geometry: f.geometry,
      });
    }
    console.log(`Seeding ${countyRows.length} US counties...`);
    await seedDataset(client, "counties", countyRows, 50);

    // Step 3: Download & seed US Incorporated Cities >= 25k pop
    console.log("Downloading US Incorporated Cities (POP100 >= 25,000)...");
    const cityFeatures = await fetchTigerLayerPaginated(26, "POP100 >= 25000", "cities");
    const cityRows = [];
    for (const f of cityFeatures) {
      const p = f.properties || {};
      const stateFips = String(p.STATE || "").padStart(2, "0");
      const base = String(p.BASENAME || p.NAME || "").trim();
      if (!base || !f.geometry) continue;
      if (stateFips === "13" && base.toLowerCase() === "cumming") continue;
      const stateName = STATE_FIPS_TO_NAME[stateFips] || "";
      const fullName = stateName ? `City of ${base}, ${stateName}` : `City of ${base}`;
      cityRows.push({
        name: fullName,
        entity_type: "city_311",
        priority: 70,
        contact_channel: "open311_json",
        contact_endpoint: `311@${slugify(base)}-gov.example`,
        open311_jurisdiction_id: `${slugify(base)}.gov`,
        metadata: {
          source: "US Census TIGERweb 2020",
          region: stateName || "United States",
          population: Number(p.POP100) || null,
        },
        geometry: f.geometry,
      });
    }
    console.log(`Seeding ${cityRows.length} US incorporated cities...`);
    await seedDataset(client, "cities", cityRows, 35);

    // Step 4: Download & seed US CDPs >= 25k pop
    console.log("Downloading US Census Designated Places (POP100 >= 25,000)...");
    const cdpFeatures = await fetchTigerLayerPaginated(28, "POP100 >= 25000", "cdps");
    const cdpRows = [];
    for (const f of cdpFeatures) {
      const p = f.properties || {};
      const stateFips = String(p.STATE || "").padStart(2, "0");
      const base = String(p.BASENAME || p.NAME || "").trim();
      if (!base || !f.geometry) continue;
      const stateName = STATE_FIPS_TO_NAME[stateFips] || "";
      const fullName = stateName
        ? `${base} Community, ${stateName}`
        : `${base} Community`;
      cdpRows.push({
        name: fullName,
        entity_type: "city_311",
        priority: 65,
        contact_channel: "open311_json",
        contact_endpoint: `services@${slugify(base)}-gov.example`,
        open311_jurisdiction_id: `${slugify(base)}.gov`,
        metadata: {
          source: "US Census TIGERweb 2020 CDP",
          region: stateName || "United States",
          population: Number(p.POP100) || null,
        },
        geometry: f.geometry,
      });
    }
    console.log(`Seeding ${cdpRows.length} US CDPs...`);
    await seedDataset(client, "cdps", cdpRows, 35);

    // Step 5: Analyze table for optimal GIST query planner stats
    console.log("Running ANALYZE public.jurisdiction_boundaries...");
    await client.query("ANALYZE public.jurisdiction_boundaries;");

    const counts = await client.query(`
      SELECT entity_type, COUNT(*)::int AS cnt
      FROM public.jurisdiction_boundaries
      GROUP BY entity_type
      ORDER BY cnt DESC;
    `);
    const total = counts.rows.reduce((sum, r) => sum + r.cnt, 0);
    console.log("Final jurisdiction_boundaries counts:");
    for (const r of counts.rows) {
      console.log(`  ${r.entity_type}: ${r.cnt}`);
    }
    console.log(`TOTAL: ${total}`);
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
