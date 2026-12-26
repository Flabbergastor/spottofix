import type { EntityType, Severity } from "@/lib/types";

export interface DynamicThresholdResult {
  threshold: number;
  areaPopulation: number;
  areaLabel: string;
  populationSource: string;
  densityPerSqMi: number | null;
  perCapitaRate: string;
  basisSummary: string;
}

const SQ_METERS_PER_SQ_MILE = 2_589_988.11;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const MAX_CACHE_SIZE = 120;

interface CachedPop {
  expiresAt: number;
  population: number;
  areaLandSqM: number | null;
  areaLabel: string;
  source: string;
}

const popCache = new Map<string, CachedPop>();

export function calculateThresholdFromPopulation(params: {
  population: number;
  areaLandSqM?: number | null;
  severity: Severity;
  entityType: EntityType;
  areaLabel: string;
  source: string;
}): DynamicThresholdResult {
  const population = Math.max(100, Math.round(params.population));
  const areaSqMi =
    params.areaLandSqM && params.areaLandSqM > 0
      ? params.areaLandSqM / SQ_METERS_PER_SQ_MILE
      : null;
  const densityPerSqMi =
    areaSqMi && areaSqMi > 0 ? Math.round(population / areaSqMi) : null;

  // Sub-linear log-squared scaling: representative for neighborhoods (~1k),
  // towns (~7k), counties (~250k), and major metros (~1M) without being impossible to reach.
  const base = 8 + 5.2 * Math.pow(Math.log10(Math.max(150, population) / 150), 2);

  // Subtle density adjustment clamped to [0.92, 1.10]
  let densityMult = 1.0;
  if (densityPerSqMi !== null) {
    if (densityPerSqMi > 4000) densityMult = 1.1;
    else if (densityPerSqMi > 1500) densityMult = 1.05;
    else if (densityPerSqMi < 350) densityMult = 0.92;
    else if (densityPerSqMi < 800) densityMult = 0.96;
  }

  // Urgent safety hazards dispatch faster with a lower quorum than cosmetic issues
  const severityMult =
    params.severity === "safety_hazard"
      ? 0.6
      : params.severity === "urgent"
        ? 0.8
        : params.severity === "cosmetic"
          ? 1.3
          : 1.0;

  const threshold = Math.max(
    6,
    Math.min(150, Math.round(base * densityMult * severityMult))
  );

  const ratio = threshold / Math.max(1, population);
  let perCapitaRate: string;
  if (ratio >= 0.005) {
    perCapitaRate = `${(ratio * 100).toFixed(1)}% of neighborhood`;
  } else if (ratio >= 0.0005) {
    perCapitaRate = `${(ratio * 1000).toFixed(1)} per 1,000 residents`;
  } else {
    perCapitaRate = `${(ratio * 10000).toFixed(1)} per 10,000 residents`;
  }

  const basisSummary = `${params.areaLabel} · pop. ${population.toLocaleString()} · ${perCapitaRate}`;

  return {
    threshold,
    areaPopulation: population,
    areaLabel: params.areaLabel,
    populationSource: params.source,
    densityPerSqMi,
    perCapitaRate,
    basisSummary,
  };
}

function fallbackPopulation(
  entityType: EntityType,
  entityName: string
): CachedPop {
  const lower = (entityName || "").toLowerCase();
  if (lower.includes("cumming")) {
    return {
      expiresAt: Date.now() + CACHE_TTL_MS,
      population: 7318,
      areaLandSqM: 18656586,
      areaLabel: "Cumming city",
      source: "US Census 2020 (cached)",
    };
  }
  if (lower.includes("austin")) {
    return {
      expiresAt: Date.now() + CACHE_TTL_MS,
      population: 961855,
      areaLandSqM: 828672256,
      areaLabel: "Austin city",
      source: "US Census 2020 (cached)",
    };
  }
  if (lower.includes("forsyth")) {
    return {
      expiresAt: Date.now() + CACHE_TTL_MS,
      population: 251283,
      areaLandSqM: 581759590,
      areaLabel: "Forsyth County",
      source: "US Census 2020 (cached)",
    };
  }
  if (entityType === "hoa") {
    return {
      expiresAt: Date.now() + CACHE_TTL_MS,
      population: 1006,
      areaLandSqM: 4433487,
      areaLabel: "Residential Block Group",
      source: "US Census median",
    };
  }
  if (entityType === "city_311") {
    return {
      expiresAt: Date.now() + CACHE_TTL_MS,
      population: 18500,
      areaLandSqM: null,
      areaLabel: entityName || "Municipality",
      source: "US Census median",
    };
  }
  return {
    expiresAt: Date.now() + CACHE_TTL_MS,
    population: 120000,
    areaLandSqM: null,
    areaLabel: entityName || "County",
    source: "US Census median",
  };
}

async function queryTigerLayer(
  layerId: number,
  lat: number,
  lng: number
): Promise<{ name: string; pop: number; areaLand: number | null } | null> {
  const url =
    `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Census2020/MapServer/${layerId}/query` +
    `?geometry=${encodeURIComponent(`${lng.toFixed(5)},${lat.toFixed(5)}`)}` +
    `&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects` +
    `&outFields=NAME,POP100,AREALAND&returnGeometry=false&f=json`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "CivicRoute/1.0 (us-civic-routing)",
        Accept: "application/json",
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      features?: Array<{
        attributes?: { NAME?: string; POP100?: number; AREALAND?: number };
      }>;
    };
    const attrs = data.features?.[0]?.attributes;
    if (!attrs || typeof attrs.POP100 !== "number" || attrs.POP100 <= 0) {
      return null;
    }
    return {
      name: String(attrs.NAME || "Local Area"),
      pop: Math.round(attrs.POP100),
      areaLand: typeof attrs.AREALAND === "number" ? attrs.AREALAND : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupAreaPopulation(
  lat: number,
  lng: number,
  entityType: EntityType,
  entityName: string
): Promise<CachedPop> {
  const key = `${entityType}:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = popCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const layers =
    entityType === "hoa"
      ? [8] // Census Block Group
      : entityType === "city_311"
        ? [26, 28, 82] // Incorporated Place -> CDP -> County
        : [82]; // County

  for (const layerId of layers) {
    const hit = await queryTigerLayer(layerId, lat, lng);
    if (hit) {
      const entry: CachedPop = {
        expiresAt: Date.now() + CACHE_TTL_MS,
        population: hit.pop,
        areaLandSqM: hit.areaLand,
        areaLabel:
          layerId === 8
            ? `${entityType === "hoa" ? "Neighborhood" : "Area"} (${hit.name})`
            : hit.name,
        source: "US Census 2020 TIGERweb",
      };
      if (popCache.size >= MAX_CACHE_SIZE) {
        const oldest = popCache.keys().next().value;
        if (oldest !== undefined) popCache.delete(oldest);
      }
      popCache.set(key, entry);
      return entry;
    }
  }

  return fallbackPopulation(entityType, entityName);
}

export async function resolveDynamicThreshold(params: {
  lat: number;
  lng: number;
  entityType: EntityType;
  entityName: string;
  severity: Severity;
}): Promise<DynamicThresholdResult> {
  const pop = await lookupAreaPopulation(
    params.lat,
    params.lng,
    params.entityType,
    params.entityName
  );
  return calculateThresholdFromPopulation({
    population: pop.population,
    areaLandSqM: pop.areaLandSqM,
    severity: params.severity,
    entityType: params.entityType,
    areaLabel: pop.areaLabel,
    source: pop.source,
  });
}
