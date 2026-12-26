import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  fetchUsViewportBoundaries,
  type BoundaryCollection,
  type BoundaryFeature,
} from "@/lib/us-spatial";

export const dynamic = "force-dynamic";

function overlapsForsythCore(
  west: number,
  south: number,
  east: number,
  north: number
): boolean {
  return east >= -84.29 && west <= -84.03 && north >= 34.05 && south <= 34.34;
}

function normalizeBoundaryKey(name: string, entityType: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/\b(roads & stormwater|public works|interstate|highway corridor|highway)\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  return `${entityType}:${cleaned}`;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const westStr = searchParams.get("west");
  const southStr = searchParams.get("south");
  const eastStr = searchParams.get("east");
  const northStr = searchParams.get("north");
  const zoomStr = searchParams.get("zoom");

  const hasBbox =
    westStr !== null && southStr !== null && eastStr !== null && northStr !== null;

  if (hasBbox) {
    const west = Number(westStr);
    const south = Number(southStr);
    const east = Number(eastStr);
    const north = Number(northStr);
    const zoom = zoomStr ? Number(zoomStr) : 12;

    if (
      [west, south, east, north, zoom].some((n) => !Number.isFinite(n)) ||
      east <= west ||
      north <= south
    ) {
      return NextResponse.json(
        { error: "Invalid viewport bounds.", features: [] },
        { status: 400 }
      );
    }

    const insideForsythCore = overlapsForsythCore(west, south, east, north);
    const supabase = getSupabaseAdmin();

    // Query PostGIS nationwide GIST bbox RPC and live US Census/OSM layers in parallel
    const [dbRes, liveFeatures] = await Promise.all([
      supabase
        ? supabase.rpc("get_boundaries_in_bbox", {
            p_west: west,
            p_south: south,
            p_east: east,
            p_north: north,
            p_zoom: Math.round(zoom),
          })
        : Promise.resolve({ data: null, error: null }),
      fetchUsViewportBoundaries({
        west,
        south,
        east,
        north,
        zoom,
      }),
    ]);

    const features: BoundaryFeature[] = [];
    const seenKeys = new Set<string>();
    const seenLowerNames = new Set<string>();

    const dbCollection = dbRes?.data as BoundaryCollection | null;
    if (dbCollection?.features?.length) {
      for (const f of dbCollection.features) {
        const lower = (f.properties?.name || "").toLowerCase();
        const key = normalizeBoundaryKey(lower, f.properties?.entity_type || "");
        if (!seenKeys.has(key) && !seenLowerNames.has(lower)) {
          seenKeys.add(key);
          seenLowerNames.add(lower);
          features.push(f);
        }
      }
    }

    for (const f of liveFeatures) {
      const lower = (f.properties?.name || "").toLowerCase();
      const entityType = f.properties?.entity_type || "";
      if (insideForsythCore && entityType === "hoa" && zoom >= 11) {
        // Keep seeded Forsyth County / Cumming HOA polygons authoritative inside core
        const hasForsythHoa = features.some(
          (existing) =>
            existing.properties?.entity_type === "hoa" &&
            existing.properties?.metadata?.source?.includes("OpenStreetMap") &&
            existing.properties?.name?.toLowerCase() === lower
        );
        if (hasForsythHoa) continue;
      }
      if (insideForsythCore && entityType === "city_311" && lower.includes("cumming")) {
        continue;
      }
      if (insideForsythCore && entityType === "county_311" && lower.includes("forsyth")) {
        continue;
      }

      const key = normalizeBoundaryKey(lower, entityType);
      if (seenKeys.has(key) || seenLowerNames.has(lower)) continue;
      seenKeys.add(key);
      seenLowerNames.add(lower);
      features.push(f);
    }

    return NextResponse.json({
      type: "FeatureCollection",
      features,
    });
  }

  // Default initial load without bbox: fast Forsyth core snapshot
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      {
        error:
          "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
        features: [],
      },
      { status: 503 }
    );
  }

  const { data, error } = await supabase.rpc("get_boundaries_geojson");
  if (error) {
    return NextResponse.json(
      {
        error: `Could not load PostGIS boundaries: ${error.message}`,
        features: [],
      },
      { status: 500 }
    );
  }

  return NextResponse.json(data ?? { type: "FeatureCollection", features: [] });
}
