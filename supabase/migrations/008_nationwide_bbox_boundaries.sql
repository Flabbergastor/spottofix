-- CivicRoute Nationwide Spatial Boundaries: Fast GIST-Indexed BBox RPC
-- Supports 5,000+ US county, city, CDP, highway, and neighborhood polygons
-- with zoom-adaptive simplification and limits.

BEGIN;
SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.get_boundaries_in_bbox(
  p_west double precision,
  p_south double precision,
  p_east double precision,
  p_north double precision,
  p_zoom integer DEFAULT 12
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  WITH params AS (
    SELECT
      ST_MakeEnvelope(p_west, p_south, p_east, p_north, 4326) AS env,
      CASE
        WHEN p_zoom <= 6 THEN 0.02
        WHEN p_zoom <= 8 THEN 0.005
        WHEN p_zoom = 9 THEN 0.0015
        WHEN p_zoom <= 11 THEN 0.0004
        ELSE 0.00012
      END AS tol,
      CASE
        WHEN p_zoom <= 6 THEN 220
        WHEN p_zoom <= 9 THEN 260
        ELSE 320
      END AS max_rows
  ),
  filtered AS (
    SELECT
      jb.id,
      jb.name,
      jb.entity_type,
      jb.priority,
      jb.contact_channel,
      jb.contact_endpoint,
      jb.is_demo_seeded,
      jb.metadata,
      jb.geom,
      p.tol
    FROM public.jurisdiction_boundaries jb
    CROSS JOIN params p
    WHERE jb.entity_type <> 'utility'
      AND COALESCE((jb.metadata->>'hidden_on_map')::boolean, false) = false
      AND jb.geom && p.env
      AND ST_Intersects(jb.geom, p.env)
      AND (
        (p_zoom <= 6 AND jb.entity_type IN ('county_311', 'city_311'))
        OR (p_zoom BETWEEN 7 AND 9 AND jb.entity_type IN ('county_311', 'city_311', 'state_dot'))
        OR (p_zoom >= 10)
      )
    ORDER BY jb.priority DESC, ST_Area(jb.geom) DESC
    LIMIT (SELECT max_rows FROM params)
  ),
  geoms AS (
    SELECT
      f.id,
      f.name,
      f.entity_type,
      f.priority,
      f.contact_channel,
      f.contact_endpoint,
      f.is_demo_seeded,
      f.metadata,
      CASE
        WHEN ST_IsEmpty(ST_SimplifyPreserveTopology(f.geom, f.tol))
          THEN f.geom
        ELSE ST_SimplifyPreserveTopology(f.geom, f.tol)
      END AS out_geom
    FROM filtered f
  )
  SELECT jsonb_build_object(
    'type', 'FeatureCollection',
    'features', COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'type', 'Feature',
          'id', g.id,
          'properties', jsonb_build_object(
            'id', g.id,
            'name', g.name,
            'entity_type', g.entity_type,
            'priority', g.priority,
            'contact_channel', g.contact_channel,
            'contact_endpoint', g.contact_endpoint,
            'is_demo_seeded', g.is_demo_seeded,
            'metadata', g.metadata
          ),
          'geometry', ST_AsGeoJSON(g.out_geom, 5)::jsonb
        )
      ),
      '[]'::jsonb
    )
  )
  FROM geoms g;
$$;

-- Keep no-bbox default fast by scoping to the Forsyth County core viewport
CREATE OR REPLACE FUNCTION public.get_boundaries_geojson()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  SELECT public.get_boundaries_in_bbox(-84.30, 34.04, -83.92, 34.35, 12);
$$;

COMMIT;
