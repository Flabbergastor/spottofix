import type { SpatialMatch } from "@/lib/types";

export interface BoundaryFeature {
  type: "Feature";
  id?: string;
  properties: {
    name: string;
    entity_type: "state_border" | "city_311" | "county_311" | "hoa" | "state_dot" | "utility";
    priority: number;
    is_demo_seeded?: boolean;
    metadata?: {
      hidden_on_map?: boolean;
      source?: string;
      region?: string;
    };
  };
  geometry: GeoJSON.Geometry;
}

export interface BoundaryCollection {
  type: "FeatureCollection";
  features: BoundaryFeature[];
}

export interface ViewportBounds {
  west: number;
  south: number;
  east: number;
  north: number;
  zoom: number;
}

const USER_AGENT = "CivicRoute/1.0 (us-civic-routing)";
const CACHE_TTL_MS = 5 * 60 * 1000;
const STATES_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 160;
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const viewportCache = new Map<string, CacheEntry<BoundaryFeature[]>>();
const pointCache = new Map<string, CacheEntry<SpatialMatch[]>>();
let statesCache: CacheEntry<BoundaryFeature[]> | null = null;

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

const STATE_FIPS_TO_NAME: Record<string, string> = {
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
};

const STATE_DOT_NAMES: Record<string, string> = {
  California: "Caltrans",
  Georgia: "Georgia DOT",
  Texas: "Texas DOT (TxDOT)",
  Florida: "Florida DOT",
  "New York": "NYSDOT",
  Pennsylvania: "PennDOT",
  Illinois: "Illinois DOT",
  Ohio: "Ohio DOT",
  Washington: "WSDOT",
  Virginia: "VDOT",
  "North Carolina": "NCDOT",
  Colorado: "CDOT",
  Arizona: "ADOT",
  Massachusetts: "MassDOT",
  "District of Columbia": "DDOT",
};

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 6500
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        ...(init.headers || {}),
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

interface OsmGeomPoint {
  lat: number;
  lon: number;
}

interface OsmElement {
  type: "way" | "relation" | "node";
  id: number;
  tags?: Record<string, string>;
  geometry?: OsmGeomPoint[];
  members?: Array<{
    type: string;
    role: string;
    geometry?: OsmGeomPoint[];
  }>;
}

function stitchRings(segments: OsmGeomPoint[][]): Array<Array<[number, number]>> {
  const segs = segments
    .filter((s) => s.length >= 2)
    .map((s) =>
      s.map(
        (p) => [Number(p.lon.toFixed(5)), Number(p.lat.toFixed(5))] as [number, number]
      )
    );

  const rings: Array<Array<[number, number]>> = [];
  const used = new Array<boolean>(segs.length).fill(false);

  const eq = (a: [number, number], b: [number, number]) =>
    a[0] === b[0] && a[1] === b[1];

  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let ring = [...segs[i]];
    if (eq(ring[0], ring[ring.length - 1]) && ring.length >= 4) {
      rings.push(ring);
      continue;
    }

    let changed = true;
    while (changed && !eq(ring[0], ring[ring.length - 1])) {
      changed = false;
      for (let j = 0; j < segs.length; j++) {
        if (used[j]) continue;
        const s = segs[j];
        if (eq(s[0], ring[ring.length - 1])) {
          ring.push(...s.slice(1));
          used[j] = true;
          changed = true;
          break;
        }
        if (eq(s[s.length - 1], ring[ring.length - 1])) {
          ring.push(...[...s.slice(0, -1)].reverse());
          used[j] = true;
          changed = true;
          break;
        }
        if (eq(s[s.length - 1], ring[0])) {
          ring = [...s.slice(0, -1), ...ring];
          used[j] = true;
          changed = true;
          break;
        }
        if (eq(s[0], ring[0])) {
          ring = [...[...s.slice(1)].reverse(), ...ring];
          used[j] = true;
          changed = true;
          break;
        }
      }
    }

    if (!eq(ring[0], ring[ring.length - 1])) {
      ring.push(ring[0]);
    }
    if (ring.length >= 4) {
      rings.push(ring);
    }
  }

  return rings;
}

function approxRingAreaSqM(ring: Array<[number, number]>): number {
  if (ring.length < 4) return 0;
  let sum = 0;
  const avgLatRad =
    (ring.reduce((acc, p) => acc + p[1], 0) / ring.length) * (Math.PI / 180);
  const kx = 111320 * Math.cos(avgLatRad);
  const ky = 110540;
  for (let i = 0; i < ring.length - 1; i++) {
    sum +=
      ring[i][0] * kx * (ring[i + 1][1] * ky) -
      ring[i + 1][0] * kx * (ring[i][1] * ky);
  }
  return Math.abs(sum) / 2;
}

function simplifyLine(
  pts: Array<[number, number]>,
  maxPoints = 180
): Array<[number, number]> {
  if (pts.length <= maxPoints) return pts;
  const step = Math.ceil(pts.length / maxPoints);
  const out: Array<[number, number]> = [];
  for (let i = 0; i < pts.length; i += step) out.push(pts[i]);
  const last = pts[pts.length - 1];
  if (out[out.length - 1][0] !== last[0] || out[out.length - 1][1] !== last[1]) {
    out.push(last);
  }
  return out;
}

function offsetForZoom(zoom: number): number {
  if (zoom >= 14) return 0.0001;
  if (zoom >= 12) return 0.0004;
  if (zoom >= 10) return 0.0012;
  if (zoom >= 8) return 0.004;
  return 0.012;
}

function geometryBboxIntersects(
  geom: GeoJSON.Geometry,
  west: number,
  south: number,
  east: number,
  north: number
): boolean {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const walk = (coords: unknown) => {
    if (!Array.isArray(coords)) return;
    if (coords.length >= 2 && typeof coords[0] === "number" && typeof coords[1] === "number") {
      if (coords[0] < minX) minX = coords[0];
      if (coords[0] > maxX) maxX = coords[0];
      if (coords[1] < minY) minY = coords[1];
      if (coords[1] > maxY) maxY = coords[1];
      return;
    }
    for (const item of coords) walk(item);
  };
  if ("coordinates" in geom) {
    walk(geom.coordinates);
  }
  return maxX >= west && minX <= east && maxY >= south && minY <= north;
}

async function fetchUsStates(): Promise<BoundaryFeature[]> {
  if (statesCache && Date.now() < statesCache.expiresAt) {
    return statesCache.value;
  }
  const url =
    `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/0/query` +
    `?where=1%3D1&outFields=NAME,STATE,STUSAB&maxAllowableOffset=0.04&geometryPrecision=3&resultRecordCount=60&f=geojson`;
  const data = await fetchJsonWithTimeout<TigerFeatureCollection>(url, {}, 7500);
  if (!data?.features?.length) return [];
  const features: BoundaryFeature[] = data.features
    .filter((f) => f.geometry)
    .map((f) => {
      const name = String(f.properties?.NAME || "US State").trim();
      const abbr = String(f.properties?.STUSAB || "").trim();
      return {
        type: "Feature" as const,
        id: `us-state-${f.properties?.STATE || slugify(name)}`,
        properties: {
          name,
          entity_type: "state_border" as const,
          priority: 20,
          metadata: {
            source: "US Census TIGERweb",
            region: abbr || "United States",
          },
        },
        geometry: f.geometry as GeoJSON.Geometry,
      };
    });
  if (features.length > 0) {
    statesCache = { expiresAt: Date.now() + STATES_CACHE_TTL_MS, value: features };
  }
  return features;
}

async function fetchOverpassWithFailover(
  query: string,
  timeoutMs = 7500
): Promise<{ elements?: OsmElement[] } | null> {
  const body = new URLSearchParams({ data: query }).toString();
  for (const endpoint of OVERPASS_ENDPOINTS) {
    const res = await fetchJsonWithTimeout<{ elements?: OsmElement[] }>(
      endpoint,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      },
      timeoutMs
    );
    if (res && Array.isArray(res.elements)) {
      return res;
    }
  }
  return null;
}

interface TigerFeatureCollection {
  features?: Array<{
    geometry?: GeoJSON.Geometry;
    properties?: Record<string, string>;
  }>;
}

/**
 * Fetches live US Census TIGERweb state/county/city/CDP/highway boundaries and
 * OpenStreetMap neighborhood & ward borders for any US viewport bbox.
 */
export async function fetchUsViewportBoundaries(
  bounds: ViewportBounds
): Promise<BoundaryFeature[]> {
  const west = Math.max(-179.9, Math.min(179.9, bounds.west));
  const east = Math.max(-179.9, Math.min(179.9, bounds.east));
  const south = Math.max(-85, Math.min(85, bounds.south));
  const north = Math.max(-85, Math.min(85, bounds.north));
  const zoom = Math.max(1, Math.min(20, Math.round(bounds.zoom)));

  const latSpan = north - south;
  const lngSpan = east - west;
  if (latSpan <= 0 || lngSpan <= 0) return [];

  const cacheKey = `${west.toFixed(2)},${south.toFixed(2)},${east.toFixed(2)},${north.toFixed(2)}@${zoom}`;
  const cached = getCached(viewportCache, cacheKey);
  if (cached) return cached;

  const offset = offsetForZoom(zoom);
  const envParam = `${west.toFixed(4)},${south.toFixed(4)},${east.toFixed(4)},${north.toFixed(4)}`;

  const tasks: Array<Promise<BoundaryFeature[]>> = [];

  // 1. Official 50 US States + DC outlines when zoomed out
  if (zoom <= 7) {
    tasks.push(
      fetchUsStates().then((allStates) =>
        allStates.filter((f) => geometryBboxIntersects(f.geometry, west, south, east, north))
      )
    );
  }

  // 2. Official US Census Incorporated Places (Cities / Towns, including <25k pop)
  if (zoom >= 8 && latSpan <= 3.5 && lngSpan <= 4.5) {
    const cityUrl =
      `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4/query` +
      `?geometry=${encodeURIComponent(envParam)}&geometryType=esriGeometryEnvelope&inSR=4326` +
      `&spatialRel=esriSpatialRelIntersects&outFields=NAME,BASENAME,STATE&maxAllowableOffset=${offset}` +
      `&geometryPrecision=4&resultRecordCount=90&f=geojson`;

    tasks.push(
      fetchJsonWithTimeout<TigerFeatureCollection>(cityUrl).then((data) => {
        if (!data?.features) return [];
        return data.features
          .filter((f) => f.geometry)
          .map((f) => {
            const base = f.properties?.BASENAME || f.properties?.NAME || "City";
            const stateName = STATE_FIPS_TO_NAME[f.properties?.STATE || ""] || "";
            return {
              type: "Feature" as const,
              id: `us-city-${slugify(base)}-${f.properties?.STATE || ""}`,
              properties: {
                name: stateName ? `City of ${base}, ${stateName}` : `City of ${base}`,
                entity_type: "city_311" as const,
                priority: 70,
                metadata: {
                  source: "US Census TIGERweb",
                  region: stateName || "United States",
                },
              },
              geometry: f.geometry as GeoJSON.Geometry,
            };
          });
      })
    );

    // 2b. Census Designated Places (suburbs & unincorporated communities)
    const cdpUrl =
      `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/5/query` +
      `?geometry=${encodeURIComponent(envParam)}&geometryType=esriGeometryEnvelope&inSR=4326` +
      `&spatialRel=esriSpatialRelIntersects&outFields=NAME,BASENAME,STATE&maxAllowableOffset=${offset}` +
      `&geometryPrecision=4&resultRecordCount=60&f=geojson`;

    tasks.push(
      fetchJsonWithTimeout<TigerFeatureCollection>(cdpUrl).then((data) => {
        if (!data?.features) return [];
        return data.features
          .filter((f) => f.geometry)
          .map((f) => {
            const base = f.properties?.BASENAME || f.properties?.NAME || "Community";
            const stateName = STATE_FIPS_TO_NAME[f.properties?.STATE || ""] || "";
            return {
              type: "Feature" as const,
              id: `us-cdp-${slugify(base)}-${f.properties?.STATE || ""}`,
              properties: {
                name: stateName ? `${base} Community, ${stateName}` : `${base} Community`,
                entity_type: "city_311" as const,
                priority: 65,
                metadata: {
                  source: "US Census TIGERweb CDP",
                  region: stateName || "United States",
                },
              },
              geometry: f.geometry as GeoJSON.Geometry,
            };
          });
      })
    );
  }

  // 3. Official US Interstates (TIGERweb Transportation Layer 2)
  if (zoom >= 8 && latSpan <= 4.0 && lngSpan <= 6.0) {
    const interstateUrl =
      `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer/2/query` +
      `?geometry=${encodeURIComponent(envParam)}&geometryType=esriGeometryEnvelope&inSR=4326` +
      `&spatialRel=esriSpatialRelIntersects&outFields=NAME,BASENAME,MTFCC&maxAllowableOffset=${offset}` +
      `&geometryPrecision=4&resultRecordCount=120&f=geojson`;

    tasks.push(
      fetchJsonWithTimeout<TigerFeatureCollection>(interstateUrl).then((data) => {
        if (!data?.features) return [];
        const grouped = new Map<string, Array<Array<[number, number]>>>();
        for (const f of data.features) {
          const g = f.geometry;
          if (!g) continue;
          const rawName = (f.properties?.NAME || f.properties?.BASENAME || "Interstate")
            .replace(/\s+/g, " ")
            .trim();
          const lines =
            g.type === "LineString"
              ? [g.coordinates as Array<[number, number]>]
              : g.type === "MultiLineString"
                ? (g.coordinates as Array<Array<[number, number]>>)
                : [];
          if (!lines.length) continue;
          const list = grouped.get(rawName) || [];
          list.push(...lines);
          grouped.set(rawName, list);
        }
        return Array.from(grouped.entries()).map(([name, coords]) => ({
          type: "Feature" as const,
          id: `tiger-i-${slugify(name)}`,
          properties: {
            name: `${name} Interstate`,
            entity_type: "state_dot" as const,
            priority: 90,
            metadata: { source: "US Census TIGERweb Transportation" },
          },
          geometry: {
            type: "MultiLineString" as const,
            coordinates: coords,
          },
        }));
      })
    );
  }

  // 4. Official US & State Highways (TIGERweb Transportation Layer 6)
  if (zoom >= 11 && latSpan <= 1.2 && lngSpan <= 1.6) {
    const hwyUrl =
      `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer/6/query` +
      `?geometry=${encodeURIComponent(envParam)}&geometryType=esriGeometryEnvelope&inSR=4326` +
      `&spatialRel=esriSpatialRelIntersects&outFields=NAME,BASENAME,MTFCC&maxAllowableOffset=${offset}` +
      `&geometryPrecision=4&resultRecordCount=100&f=geojson`;

    tasks.push(
      fetchJsonWithTimeout<TigerFeatureCollection>(hwyUrl).then((data) => {
        if (!data?.features) return [];
        const grouped = new Map<string, Array<Array<[number, number]>>>();
        for (const f of data.features) {
          const g = f.geometry;
          if (!g) continue;
          const rawName = (f.properties?.NAME || f.properties?.BASENAME || "State Highway")
            .replace(/\s+/g, " ")
            .trim();
          const lines =
            g.type === "LineString"
              ? [g.coordinates as Array<[number, number]>]
              : g.type === "MultiLineString"
                ? (g.coordinates as Array<Array<[number, number]>>)
                : [];
          if (!lines.length) continue;
          const list = grouped.get(rawName) || [];
          list.push(...lines);
          grouped.set(rawName, list);
        }
        return Array.from(grouped.entries()).map(([name, coords]) => ({
          type: "Feature" as const,
          id: `tiger-hw-${slugify(name)}`,
          properties: {
            name: `${name} Highway`,
            entity_type: "state_dot" as const,
            priority: 88,
            metadata: { source: "US Census TIGERweb Transportation" },
          },
          geometry: {
            type: "MultiLineString" as const,
            coordinates: coords,
          },
        }));
      })
    );
  }

  // 5. Real OpenStreetMap neighborhood, subdivision, borough & ward borders
  if (zoom >= 11 && latSpan <= 0.55 && lngSpan <= 0.75) {
    const query = `[out:json][timeout:8];(way["landuse"="residential"]["name"](${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)});relation["landuse"="residential"]["name"](${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)});way["place"~"neighbourhood|suburb|quarter"]["name"](${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)});relation["place"~"neighbourhood|suburb|quarter"]["name"](${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)});relation["boundary"="administrative"]["admin_level"~"^(9|10)$"]["name"](${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)}););out geom;`;

    tasks.push(
      fetchOverpassWithFailover(query, 7500).then((data) => {
        const els = data?.elements || [];
        const hoodCandidates: Array<{ area: number; feature: BoundaryFeature }> = [];
        const seenHoodNames = new Set<string>();

        for (const el of els) {
          const tags = el.tags || {};
          const name = (tags.name || "").trim();
          if (!name) continue;
          const lower = name.toLowerCase();
          if (seenHoodNames.has(lower)) continue;

          let rings: Array<Array<[number, number]>> = [];
          if (el.type === "way" && el.geometry && el.geometry.length >= 4) {
            const first = el.geometry[0];
            const last = el.geometry[el.geometry.length - 1];
            if (first.lat === last.lat && first.lon === last.lon) {
              rings = [
                el.geometry.map(
                  (p) => [Number(p.lon.toFixed(5)), Number(p.lat.toFixed(5))] as [number, number]
                ),
              ];
            }
          } else if (el.type === "relation" && el.members) {
            const outerSegs = el.members
              .filter((m) => m.role === "outer" && m.geometry && m.geometry.length >= 2)
              .map((m) => m.geometry as OsmGeomPoint[]);
            rings = stitchRings(outerSegs);
          }

          if (rings.length === 0) continue;
          const simplifiedRings = rings.map((r) => simplifyLine(r, 140));
          const totalArea = simplifiedRings.reduce((sum, r) => sum + approxRingAreaSqM(r), 0);
          if (totalArea < 18000) continue;

          seenHoodNames.add(lower);
          hoodCandidates.push({
            area: totalArea,
            feature: {
              type: "Feature",
              id: `osm-hood-${el.type}-${el.id}`,
              properties: {
                name,
                entity_type: "hoa",
                priority: 100,
                metadata: { source: "OpenStreetMap" },
              },
              geometry: {
                type: "MultiPolygon",
                coordinates: simplifiedRings.map((r) => [r]),
              },
            },
          });
        }

        hoodCandidates.sort((a, b) => b.area - a.area);
        return hoodCandidates.slice(0, 160).map((c) => c.feature);
      })
    );
  }

  const settled = await Promise.all(tasks);
  const merged = settled.flat();
  if (merged.length > 0) {
    setCached(viewportCache, cacheKey, merged);
  }
  return merged;
}

/**
 * Deterministic nationwide US point-in-polygon lookup using US Census TIGERweb
 * (Places, Counties, States) plus OpenStreetMap Overpass (neighborhood & highway).
 * Used as Stage 0 fallback whenever a pin is outside seeded PostGIS polygons.
 */
export async function lookupUsJurisdictionsAtPoint(
  lat: number,
  lng: number
): Promise<SpatialMatch[]> {
  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = getCached(pointCache, cacheKey);
  if (cached) return cached;

  const pt = `${lng.toFixed(6)},${lat.toFixed(6)}`;
  const baseQuery = `geometry=${encodeURIComponent(pt)}&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&returnGeometry=false&f=json`;

  const [placeRes, countyRes, stateRes, osmRes] = await Promise.all([
    fetchJsonWithTimeout<{ features?: Array<{ attributes?: Record<string, string> }> }>(
      `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4/query?${baseQuery}&outFields=NAME,BASENAME,STATE`,
      {},
      5000
    ),
    fetchJsonWithTimeout<{ features?: Array<{ attributes?: Record<string, string> }> }>(
      `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/1/query?${baseQuery}&outFields=NAME,BASENAME,STATE`,
      {},
      5000
    ),
    fetchJsonWithTimeout<{ features?: Array<{ attributes?: Record<string, string> }> }>(
      `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/0/query?${baseQuery}&outFields=NAME,STATE`,
      {},
      5000
    ),
    fetchOverpassWithFailover(
      `[out:json][timeout:6];(is_in(${lat.toFixed(6)},${lng.toFixed(6)})->.a;way(pivot.a)["landuse"="residential"]["name"];relation(pivot.a)["landuse"="residential"]["name"];way(pivot.a)["place"~"neighbourhood|suburb|quarter"]["name"];relation(pivot.a)["place"~"neighbourhood|suburb|quarter"]["name"];relation(pivot.a)["boundary"="administrative"]["admin_level"~"^(9|10)$"]["name"];way(around:45,${lat.toFixed(6)},${lng.toFixed(6)})["highway"~"motorway|trunk"]["ref"];);out tags;`,
      6000
    ),
  ]);

  const matches: SpatialMatch[] = [];

  const stateName =
    stateRes?.features?.[0]?.attributes?.NAME ||
    STATE_FIPS_TO_NAME[countyRes?.features?.[0]?.attributes?.STATE || ""] ||
    "";
  const dotName =
    STATE_DOT_NAMES[stateName] ||
    (stateName ? `${stateName} DOT` : "State Department of Transportation");

  // Neighborhood / HOA (priority 100) & Highway (priority 90) from OSM
  const osmEls = osmRes?.elements || [];
  const addedNames = new Set<string>();
  for (const el of osmEls) {
    const tags = el.tags || {};
    if (tags.highway && tags.ref) {
      const ref = tags.ref.split(";")[0].trim();
      const hwName = `${dotName} (${ref} Corridor)`;
      if (!addedNames.has(hwName)) {
        addedNames.add(hwName);
        matches.push({
          id: `us-dot-${el.id}`,
          name: hwName,
          entity_type: "state_dot",
          priority: 90,
          contact_channel: "utility_dot_report",
          contact_endpoint: `maintenance@${slugify(dotName)}-us.example`,
          open311_jurisdiction_id: null,
          is_demo_seeded: false,
          metadata: { source: "OpenStreetMap", route: ref, state: stateName },
          is_contained: true,
          distance_m: 0,
          boundary_edge_distance_m: 30,
        });
      }
    } else if (tags.name && (tags.landuse === "residential" || tags.place)) {
      const hoodName = tags.name.trim();
      const lowerHood = hoodName.toLowerCase();
      const placeType = (tags.place || "").toLowerCase();
      const isTooBroad =
        ["country", "continent", "region", "state", "county", "city", "town", "village"].includes(placeType) ||
        lowerHood.includes("united states") ||
        lowerHood.includes("north america") ||
        lowerHood === (stateName || "").toLowerCase() ||
        (tags.admin_level && Number(tags.admin_level) <= 8);
      if (!isTooBroad && !addedNames.has(hoodName)) {
        addedNames.add(hoodName);
        matches.push({
          id: `us-hood-${el.id}`,
          name: `${hoodName} Neighborhood / HOA`,
          entity_type: "hoa",
          priority: 100,
          contact_channel: "hoa_ccr_email",
          contact_endpoint: `management@${slugify(hoodName)}-hoa.example`,
          open311_jurisdiction_id: null,
          is_demo_seeded: false,
          metadata: { source: "OpenStreetMap", state: stateName },
          is_contained: true,
          distance_m: 0,
          boundary_edge_distance_m: 45,
        });
      }
    }
  }

  // City / Incorporated Place (priority 70) from US Census TIGERweb
  const placeAttrs = placeRes?.features?.[0]?.attributes;
  if (placeAttrs?.BASENAME) {
    const cityName = placeAttrs.BASENAME;
    matches.push({
      id: `us-city-${slugify(cityName)}`,
      name: `City of ${cityName} Public Works`,
      entity_type: "city_311",
      priority: 70,
      contact_channel: "open311_json",
      contact_endpoint: `311@${slugify(cityName)}-gov.example`,
      open311_jurisdiction_id: `${slugify(cityName)}.gov`,
      is_demo_seeded: false,
      metadata: { source: "US Census TIGERweb", state: stateName },
      is_contained: true,
      distance_m: 0,
      boundary_edge_distance_m: 250,
    });
  }

  // County (priority 50) from US Census TIGERweb
  const countyAttrs = countyRes?.features?.[0]?.attributes;
  if (countyAttrs?.NAME) {
    const countyName = countyAttrs.NAME;
    matches.push({
      id: `us-county-${slugify(countyName)}`,
      name: `${countyName} Public Works`,
      entity_type: "county_311",
      priority: 50,
      contact_channel: "open311_json",
      contact_endpoint: `publicworks@${slugify(countyName)}-gov.example`,
      open311_jurisdiction_id: `${slugify(countyName)}.gov`,
      is_demo_seeded: false,
      metadata: { source: "US Census TIGERweb", state: stateName },
      is_contained: true,
      distance_m: 0,
      boundary_edge_distance_m: 1000,
    });
  }

  matches.sort((a, b) => b.priority - a.priority);
  if (matches.length > 0) {
    setCached(pointCache, cacheKey, matches);
  }
  return matches;
}
