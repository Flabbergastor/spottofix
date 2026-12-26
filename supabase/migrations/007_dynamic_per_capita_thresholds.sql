-- CivicRoute Migration 007: Population per-capita dynamic confirmation thresholds
-- Replaces flat 3-confirmation threshold with Census 2020 population-scaled quorum.

SET search_path = public, extensions;

-- 1. Add population metadata columns
ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS area_population integer,
  ADD COLUMN IF NOT EXISTS area_population_label text,
  ADD COLUMN IF NOT EXISTS per_capita_basis text;

ALTER TABLE public.tickets
  ALTER COLUMN confirmation_threshold SET DEFAULT 15;

-- 2. Update confirm_ticket_once to escalate severity proportionally to confirmation_threshold
DROP FUNCTION IF EXISTS public.confirm_ticket_once(uuid, text, text, text, text);

CREATE OR REPLACE FUNCTION public.confirm_ticket_once(
  p_ticket_id uuid,
  p_voter_key text,
  p_fingerprint_hash text DEFAULT NULL,
  p_photo_data_url text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS TABLE (
  already_confirmed boolean,
  ticket_row jsonb
)
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_existing_ticket public.tickets;
  v_updated_ticket public.tickets;
  v_inserted_count integer := 0;
  v_entry jsonb;
  v_threshold integer;
BEGIN
  SELECT * INTO v_existing_ticket
  FROM public.tickets
  WHERE id = p_ticket_id
  FOR UPDATE;

  IF v_existing_ticket.id IS NULL THEN
    RAISE EXCEPTION 'Ticket not found: %', p_ticket_id;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.ticket_confirmations tc
    WHERE tc.ticket_id = p_ticket_id
      AND (
        tc.voter_key = p_voter_key
        OR (p_fingerprint_hash IS NOT NULL AND tc.fingerprint_hash = p_fingerprint_hash)
      )
  ) THEN
    RETURN QUERY SELECT true, to_jsonb(v_existing_ticket);
    RETURN;
  END IF;

  INSERT INTO public.ticket_confirmations (ticket_id, voter_key, fingerprint_hash)
  VALUES (p_ticket_id, p_voter_key, p_fingerprint_hash)
  ON CONFLICT DO NOTHING;

  GET DIAGNOSTICS v_inserted_count = ROW_COUNT;

  IF v_inserted_count = 0 THEN
    RETURN QUERY SELECT true, to_jsonb(v_existing_ticket);
    RETURN;
  END IF;

  v_threshold := GREATEST(6, COALESCE(v_existing_ticket.confirmation_threshold, 15));

  v_entry := jsonb_build_object(
    'added_at', now(),
    'note', COALESCE(NULLIF(trim(p_note), ''), 'Neighbor confirmed this issue'),
    'photo_data_url', p_photo_data_url
  );

  UPDATE public.tickets
  SET
    upvotes = upvotes + 1,
    severity = CASE
      WHEN (upvotes + 1) >= GREATEST(3, CEIL(v_threshold * 0.85)) THEN 'safety_hazard'
      WHEN (upvotes + 1) >= GREATEST(2, CEIL(v_threshold * 0.50)) AND severity IN ('cosmetic', 'standard') THEN 'urgent'
      ELSE severity
    END,
    evidence_photos = CASE
      WHEN p_photo_data_url IS NOT NULL OR NULLIF(trim(COALESCE(p_note, '')), '') IS NOT NULL
        THEN evidence_photos || jsonb_build_array(v_entry)
      ELSE evidence_photos
    END,
    updated_at = now()
  WHERE id = p_ticket_id
  RETURNING * INTO v_updated_ticket;

  RETURN QUERY SELECT false, to_jsonb(v_updated_ticket);
END;
$$;

-- 3. Update insert_ticket_with_location with optional population threshold fields
CREATE OR REPLACE FUNCTION public.insert_ticket_with_location(
  p_ticket_code text,
  p_status text,
  p_title text,
  p_description text,
  p_photo_data_url text,
  p_address text,
  p_lat double precision,
  p_lng double precision,
  p_defect_category text,
  p_asset_type text,
  p_severity text,
  p_confidence double precision,
  p_routed_entity_name text,
  p_routed_entity_type text,
  p_routing_reason text,
  p_cited_clauses jsonb,
  p_competing_jurisdictions jsonb,
  p_verification_reason text,
  p_dispatch_format text,
  p_dispatch_payload jsonb,
  p_spatial_matches jsonb,
  p_agent_trace jsonb,
  p_embedding vector(768),
  p_is_sample_demo boolean DEFAULT false,
  p_jurisdiction_key text DEFAULT NULL,
  p_reporter_email text DEFAULT NULL,
  p_reporter_verified boolean DEFAULT false,
  p_privacy_redacted boolean DEFAULT false,
  p_redaction_count integer DEFAULT 0,
  p_confirmation_threshold integer DEFAULT 15,
  p_area_population integer DEFAULT NULL,
  p_area_population_label text DEFAULT NULL,
  p_per_capita_basis text DEFAULT NULL
)
RETURNS public.tickets
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_row public.tickets;
BEGIN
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
    routing_reason,
    cited_clauses,
    competing_jurisdictions,
    verification_reason,
    dispatch_format,
    dispatch_payload,
    spatial_matches,
    agent_trace,
    embedding,
    is_sample_demo,
    jurisdiction_key,
    reporter_email,
    reporter_verified,
    privacy_redacted,
    redaction_count,
    confirmation_threshold,
    area_population,
    area_population_label,
    per_capita_basis
  ) VALUES (
    p_ticket_code,
    p_status,
    p_title,
    p_description,
    p_photo_data_url,
    p_address,
    p_lat,
    p_lng,
    ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography,
    p_defect_category,
    p_asset_type,
    p_severity,
    p_confidence,
    p_routed_entity_name,
    p_routed_entity_type,
    p_routing_reason,
    COALESCE(p_cited_clauses, '[]'::jsonb),
    COALESCE(p_competing_jurisdictions, '[]'::jsonb),
    p_verification_reason,
    p_dispatch_format,
    p_dispatch_payload,
    COALESCE(p_spatial_matches, '[]'::jsonb),
    COALESCE(p_agent_trace, '[]'::jsonb),
    p_embedding,
    p_is_sample_demo,
    p_jurisdiction_key,
    p_reporter_email,
    COALESCE(p_reporter_verified, false),
    COALESCE(p_privacy_redacted, false),
    COALESCE(p_redaction_count, 0),
    GREATEST(6, COALESCE(p_confirmation_threshold, 15)),
    p_area_population,
    p_area_population_label,
    p_per_capita_basis
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- 4. Update list_nearby_tickets RPC to expose area_population & per_capita_basis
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
  area_population integer,
  area_population_label text,
  per_capita_basis text,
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
    f.area_population,
    f.area_population_label,
    f.per_capita_basis,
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

-- 5. Backfill seeded tickets with real US Census 2020 POP100 & representative per-capita quorums
-- City of Cumming (POP100 = 7,318)
UPDATE public.tickets SET
  area_population = 7318,
  area_population_label = 'Cumming city',
  confirmation_threshold = 18,
  upvotes = 17,
  per_capita_basis = 'Cumming city · pop. 7,318 · 2.5 per 1,000 residents'
WHERE ticket_code = 'CR-2026-1001';

UPDATE public.tickets SET
  area_population = 7318,
  area_population_label = 'Cumming city',
  confirmation_threshold = 14,
  upvotes = 6,
  per_capita_basis = 'Cumming city · pop. 7,318 · 1.9 per 1,000 residents'
WHERE ticket_code = 'CR-2026-1012';

UPDATE public.tickets SET
  area_population = 7318,
  area_population_label = 'Cumming city',
  confirmation_threshold = 18,
  upvotes = 21,
  per_capita_basis = 'Cumming city · pop. 7,318 · 2.5 per 1,000 residents'
WHERE ticket_code = 'CR-2026-1005';

UPDATE public.tickets SET
  area_population = 7318,
  area_population_label = 'Cumming city',
  confirmation_threshold = 14,
  upvotes = 16,
  per_capita_basis = 'Cumming city · pop. 7,318 · 1.9 per 1,000 residents'
WHERE ticket_code = 'CR-2026-1006';

-- Forsyth County (POP100 = 251,283)
UPDATE public.tickets SET
  area_population = 251283,
  area_population_label = 'Forsyth County',
  confirmation_threshold = 37,
  upvotes = 12,
  per_capita_basis = 'Forsyth County · pop. 251,283 · 1.5 per 10,000 residents'
WHERE ticket_code = 'CR-2026-1002';

UPDATE public.tickets SET
  area_population = 251283,
  area_population_label = 'Forsyth County',
  confirmation_threshold = 37,
  upvotes = 42,
  per_capita_basis = 'Forsyth County · pop. 251,283 · 1.5 per 10,000 residents'
WHERE ticket_code = 'CR-2026-1003';

UPDATE public.tickets SET
  area_population = 251283,
  area_population_label = 'Forsyth County',
  confirmation_threshold = 49,
  upvotes = 53,
  per_capita_basis = 'Forsyth County · pop. 251,283 · 2.0 per 10,000 residents'
WHERE ticket_code = 'CR-2026-1007';

UPDATE public.tickets SET
  area_population = 251283,
  area_population_label = 'Forsyth County',
  confirmation_threshold = 49,
  upvotes = 19,
  per_capita_basis = 'Forsyth County · pop. 251,283 · 2.0 per 10,000 residents'
WHERE ticket_code = 'CR-2026-1008';

UPDATE public.tickets SET
  area_population = 251283,
  area_population_label = 'Forsyth County',
  confirmation_threshold = 37,
  upvotes = 39,
  per_capita_basis = 'Forsyth County · pop. 251,283 · 1.5 per 10,000 residents'
WHERE ticket_code = 'CR-2026-1010';

UPDATE public.tickets SET
  area_population = 251283,
  area_population_label = 'Forsyth County',
  confirmation_threshold = 49,
  upvotes = 51,
  per_capita_basis = 'Forsyth County · pop. 251,283 · 2.0 per 10,000 residents'
WHERE ticket_code = 'CR-2026-1011';

UPDATE public.tickets SET
  area_population = 251283,
  area_population_label = 'Forsyth County',
  confirmation_threshold = 79,
  upvotes = 81,
  per_capita_basis = 'Forsyth County · pop. 251,283 · 3.1 per 10,000 residents'
WHERE ticket_code = 'CR-2026-1014';

-- Neighborhood / HOA Block Groups (POP100 = 1,006)
UPDATE public.tickets SET
  area_population = 1006,
  area_population_label = 'Neighborhood (Block Group 1)',
  confirmation_threshold = 9,
  upvotes = 11,
  per_capita_basis = 'Neighborhood (Block Group 1) · pop. 1,006 · 0.9% of neighborhood'
WHERE ticket_code = 'CR-2026-1004';

UPDATE public.tickets SET
  area_population = 1006,
  area_population_label = 'Neighborhood (Block Group 1)',
  confirmation_threshold = 11,
  upvotes = 4,
  per_capita_basis = 'Neighborhood (Block Group 1) · pop. 1,006 · 1.1% of neighborhood'
WHERE ticket_code = 'CR-2026-1009';

UPDATE public.tickets SET
  area_population = 1006,
  area_population_label = 'Neighborhood (Block Group 1)',
  confirmation_threshold = 11,
  upvotes = 3,
  per_capita_basis = 'Neighborhood (Block Group 1) · pop. 1,006 · 1.1% of neighborhood'
WHERE ticket_code = 'CR-2026-1013';

-- Austin, TX (POP100 = 961,855)
UPDATE public.tickets SET
  area_population = 961855,
  area_population_label = 'Austin city',
  confirmation_threshold = 84,
  upvotes = 14,
  per_capita_basis = 'Austin city · pop. 961,855 · 0.9 per 10,000 residents'
WHERE ticket_code = 'CR-2026-1015';
