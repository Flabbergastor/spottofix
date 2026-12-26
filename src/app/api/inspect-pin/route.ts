import { NextRequest, NextResponse } from "next/server";
import { detectEdgeAmbiguity } from "@/lib/agents/policy-agent";
import {
  calculateThresholdFromPopulation,
  lookupAreaPopulation,
} from "@/lib/population-threshold";
import { getSupabaseAdmin } from "@/lib/supabase";
import { deriveJurisdictionKey, type EntityType, type SpatialMatch } from "@/lib/types";
import { lookupUsJurisdictionsAtPoint } from "@/lib/us-spatial";

export const dynamic = "force-dynamic";

function describeBoundaryKind(
  entityType: string,
  isAmbiguous: boolean
): string {
  if (isAmbiguous) return "Ambiguous edge (within buffer)";
  switch (entityType) {
    case "city_311":
      return "Public street polygon";
    case "hoa":
      return "Private HOA polygon";
    case "state_dot":
      return "State highway corridor";
    case "county_311":
      return "County jurisdiction";
    case "utility":
      return "Utility service area";
    default:
      return "Local jurisdiction";
  }
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return NextResponse.json({ error: "Invalid lat/lng coordinates." }, { status: 400 });
  }

  let matches: SpatialMatch[] = [];
  let source = "Boundary lookup";

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.rpc("lookup_jurisdictions_at_point", {
      p_lat: lat,
      p_lng: lng,
      p_edge_buffer_m: 30,
    });
    if (!error && Array.isArray(data)) {
      matches = data as SpatialMatch[];
    }
  }

  const hasHyperLocal = matches.some(
    (m) => m.is_contained && (m.entity_type === "hoa" || m.entity_type === "state_dot")
  );
  if (!hasHyperLocal) {
    const usMatches = await lookupUsJurisdictionsAtPoint(lat, lng);
    if (usMatches.length > 0) {
      if (matches.filter((m) => m.is_contained).length === 0) {
        matches = usMatches;
        source = "US Census + OSM";
      } else {
        const existingKeys = new Set(
          matches.map((m) => `${m.entity_type}:${m.name.toLowerCase()}`)
        );
        let mergedAny = false;
        for (const um of usMatches) {
          const key = `${um.entity_type}:${um.name.toLowerCase()}`;
          const alreadyHasCity =
            um.entity_type === "city_311" &&
            matches.some((m) => m.is_contained && m.entity_type === "city_311");
          if (alreadyHasCity || existingKeys.has(key)) continue;
          if (
            um.entity_type === "hoa" ||
            um.entity_type === "state_dot" ||
            um.entity_type === "city_311"
          ) {
            existingKeys.add(key);
            matches.push(um);
            mergedAny = true;
          }
        }
        if (mergedAny) {
          matches.sort((a, b) => {
            if (a.is_contained !== b.is_contained) return a.is_contained ? -1 : 1;
            return b.priority - a.priority;
          });
          source = "Boundary lookup";
        }
      }
    }
  }

  const ambiguity = detectEdgeAmbiguity(matches);
  const primary = matches.find((m) => m.is_contained) ?? matches[0] ?? null;
  const ownerName = primary ? primary.name : "Unmapped US Area";
  const entityType: EntityType = primary ? primary.entity_type : "county_311";

  const pop = await lookupAreaPopulation(lat, lng, entityType, ownerName);
  const safetyDyn = calculateThresholdFromPopulation({
    population: pop.population,
    areaLandSqM: pop.areaLandSqM,
    severity: "safety_hazard",
    entityType,
    areaLabel: pop.areaLabel,
    source: pop.source,
  });
  const standardDyn = calculateThresholdFromPopulation({
    population: pop.population,
    areaLandSqM: pop.areaLandSqM,
    severity: "standard",
    entityType,
    areaLabel: pop.areaLabel,
    source: pop.source,
  });

  const borderDistanceM = primary
    ? Number(
        (primary.is_contained
          ? primary.boundary_edge_distance_m
          : primary.distance_m
        ).toFixed(1)
      )
    : null;
  const borderDistanceFt =
    borderDistanceM !== null ? Math.round(borderDistanceM * 3.28084) : null;

  return NextResponse.json({
    lat,
    lng,
    source,
    ownerName,
    entityType,
    jurisdictionKey: primary ? deriveJurisdictionKey(entityType, ownerName) : "local",
    isAmbiguous: ambiguity.isAmbiguous,
    ambiguityDetail: ambiguity.detail,
    boundaryKind: primary
      ? describeBoundaryKind(entityType, ambiguity.isAmbiguous)
      : "Outside seeded boundary",
    borderDistanceM,
    borderDistanceFt,
    containedCount: matches.filter((m) => m.is_contained).length,
    areaPopulation: standardDyn.areaPopulation,
    areaLabel: standardDyn.areaLabel,
    populationSource: standardDyn.populationSource,
    safetyThreshold: safetyDyn.threshold,
    standardThreshold: standardDyn.threshold,
    perCapitaRate: standardDyn.perCapitaRate,
    competingNames: matches.slice(0, 3).map((m) => ({
      name: m.name,
      entityType: m.entity_type,
      distanceM: Math.round(m.is_contained ? m.boundary_edge_distance_m : m.distance_m),
    })),
  });
}
