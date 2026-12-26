-- CivicRoute Migration 005: Community confirmation threshold before dispatch (3/3)
-- plus strict 50-mile PostGIS radius filtering and 10-per-page pagination RPC.

SET search_path = public, extensions;

-- 1. Expand status check constraint to include 'pending_confirmations'
ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS tickets_status_check;
ALTER TABLE public.tickets
  ADD CONSTRAINT tickets_status_check
  CHECK (
    status IN (
      'pending_confirmations',
      'dispatched',
      'needs_verification',
      'acknowledged',
      'in_progress',
      'resolved'
    )
  );

-- 2. Add confirmation_threshold column (default 3 residents before auto-dispatch)
ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS confirmation_threshold integer NOT NULL DEFAULT 3;

-- 3. PostGIS 50-mile radius + pagination RPC
DROP FUNCTION IF EXISTS public.list_nearby_tickets(
  double precision,
  double precision,
  double precision,
  text,
  text,
  text,
  integer,
  integer
);

CREATE OR REPLACE FUNCTION public.list_nearby_tickets(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision DEFAULT 80467.2,
  p_entity_type text DEFAULT NULL,
  p_severity text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 10,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  ticket_code text,
  status text,
  title text,
  description text,
  photo_data_url text,
  evidence_photos jsonb,
  address text,
  lat double precision,
  lng double precision,
  defect_category text,
  asset_type text,
  severity text,
  confidence double precision,
  routed_entity_name text,
  routed_entity_type text,
  routing_reason text,
  cited_clauses jsonb,
  competing_jurisdictions jsonb,
  verification_reason text,
  dispatch_format text,
  dispatch_payload jsonb,
  spatial_matches jsonb,
  agent_trace jsonb,
  upvotes integer,
  confirmation_threshold integer,
  is_sample_demo boolean,
  jurisdiction_key text,
  reporter_verified boolean,
  privacy_redacted boolean,
  redaction_count integer,
  resolution_note text,
  resolution_photo_data_url text,
  resolution_ai_verdict jsonb,
  updated_by text,
  updated_at timestamptz,
  created_at timestamptz,
  distance_miles double precision,
  total_count bigint
)
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  WITH pt AS (
    SELECT ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography AS g
  ),
  filtered AS (
    SELECT
      t.*,
      ROUND((ST_Distance(t.location, pt.g) / 1609.344)::numeric, 1)::double precision AS dist_mi
    FROM public.tickets t
    CROSS JOIN pt
    WHERE ST_DWithin(t.location, pt.g, p_radius_m)
      AND (p_entity_type IS NULL OR p_entity_type = '' OR p_entity_type = 'all' OR t.routed_entity_type = p_entity_type)
      AND (p_severity IS NULL OR p_severity = '' OR p_severity = 'all' OR t.severity = p_severity)
      AND (p_status IS NULL OR p_status = '' OR p_status = 'all' OR t.status = p_status)
  )
  SELECT
    f.id,
    f.ticket_code,
    f.status,
    f.title,
    f.description,
    f.photo_data_url,
    f.evidence_photos,
    f.address,
    f.lat,
    f.lng,
    f.defect_category,
    f.asset_type,
    f.severity,
    f.confidence,
    f.routed_entity_name,
    f.routed_entity_type,
    f.routing_reason,
    f.cited_clauses,
    f.competing_jurisdictions,
    f.verification_reason,
    f.dispatch_format,
    f.dispatch_payload,
    f.spatial_matches,
    f.agent_trace,
    f.upvotes,
    f.confirmation_threshold,
    f.is_sample_demo,
    f.jurisdiction_key,
    f.reporter_verified,
    f.privacy_redacted,
    f.redaction_count,
    f.resolution_note,
    f.resolution_photo_data_url,
    f.resolution_ai_verdict,
    f.updated_by,
    f.updated_at,
    f.created_at,
    f.dist_mi AS distance_miles,
    COUNT(*) OVER() AS total_count
  FROM filtered f
  ORDER BY f.created_at DESC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 10), 10))
  OFFSET GREATEST(0, COALESCE(p_offset, 0));
$$;

-- 4. Move seeded 'dispatched' tickets below threshold (< 3 confirmations) to 'pending_confirmations'
--    CR-2026-1001 sits at 2/3 so 1 confirmation reaches threshold (3/3) and auto-dispatches live!
UPDATE public.tickets
SET status = 'pending_confirmations'
WHERE status = 'dispatched'
  AND upvotes < COALESCE(confirmation_threshold, 3);

-- Remove dispatch_logs for tickets now awaiting community confirmations
DELETE FROM public.dispatch_logs
WHERE ticket_id IN (
  SELECT id FROM public.tickets WHERE status = 'pending_confirmations'
);

-- 5. Insert 1 out-of-radius test ticket in Austin, TX (>800 mi from Cumming) to prove the 50-mile filter
INSERT INTO public.tickets (
  ticket_code,
  status,
  title,
  description,
  photo_data_url,
  address,
  lat,
  lng,
  location,
  defect_category,
  asset_type,
  severity,
  confidence,
  routed_entity_name,
  routed_entity_type,
  jurisdiction_key,
  routing_reason,
  cited_clauses,
  competing_jurisdictions,
  dispatch_format,
  dispatch_payload,
  spatial_matches,
  agent_trace,
  upvotes,
  confirmation_threshold,
  is_sample_demo,
  created_at,
  updated_at
) VALUES (
  'CR-2026-1015',
  'pending_confirmations',
  'Cracked sidewalk panel near Congress Ave crosswalk',
  'Broken concrete panel next to curb ramp on South Congress Ave in Austin, TX. Used to demonstrate strict 50-mile radius filtering.',
  NULL,
  '1005 Congress Ave, Austin, TX 78701',
  30.2672,
  -97.7431,
  ST_SetSRID(ST_MakePoint(-97.7431, 30.2672), 4326)::geography,
  'sidewalk_ada',
  'concrete_sidewalk',
  'standard',
  0.89,
  'City of Austin, Texas',
  'city_311',
  'city_of_austin_texas',
  'Pin sits inside Austin municipal limits via live US Census boundary check.',
  '[]'::jsonb,
  '[]'::jsonb,
  'open311_json',
  '{"jurisdiction_id":"austintexas.gov","service_code":"SIDEWALK_ADA","address_string":"1005 Congress Ave, Austin, TX 78701"}'::jsonb,
  '[]'::jsonb,
  '[]'::jsonb,
  1,
  3,
  true,
  now() - interval '6 hours',
  now() - interval '6 hours'
)
ON CONFLICT (ticket_code) DO NOTHING;
