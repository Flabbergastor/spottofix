-- CivicRoute Migration 004: City Ops statuses, privacy redaction, Before/After AI
-- resolution verification, resident verification, admin profiles/invites, and RLS.

SET search_path = public, extensions;

-- 1. Expand ticket status constraint to include 'in_progress'
ALTER TABLE public.tickets DROP CONSTRAINT IF EXISTS tickets_status_check;
ALTER TABLE public.tickets
  ADD CONSTRAINT tickets_status_check
  CHECK (status IN ('dispatched', 'needs_verification', 'acknowledged', 'in_progress', 'resolved'));

-- 2. Add ops, verification, privacy redaction, and resolution proof columns
ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS jurisdiction_key text,
  ADD COLUMN IF NOT EXISTS reporter_email text,
  ADD COLUMN IF NOT EXISTS reporter_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS privacy_redacted boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS redaction_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS resolution_note text,
  ADD COLUMN IF NOT EXISTS resolution_photo_data_url text,
  ADD COLUMN IF NOT EXISTS resolution_ai_verdict jsonb,
  ADD COLUMN IF NOT EXISTS updated_by text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_tickets_jurisdiction_key
  ON public.tickets (jurisdiction_key);

-- Backfill jurisdiction_key for any existing tickets
UPDATE public.tickets
SET jurisdiction_key = CASE
  WHEN routed_entity_type = 'hoa' THEN 'hoa_demo'
  WHEN routed_entity_type = 'state_dot' THEN 'gdot'
  WHEN routed_entity_type = 'utility' THEN 'utility'
  WHEN routed_entity_type = 'city_311' AND lower(routed_entity_name) LIKE '%cumming%' THEN 'city_cumming'
  WHEN routed_entity_type = 'county_311' AND lower(routed_entity_name) LIKE '%forsyth%' THEN 'forsyth_county'
  ELSE lower(regexp_replace(coalesce(routed_entity_name, 'local'), '[^a-zA-Z0-9]+', '_', 'g'))
END
WHERE jurisdiction_key IS NULL;

-- 3. Update find_duplicate_tickets to return photo_data_url and description for side-by-side comparison
DROP FUNCTION IF EXISTS public.find_duplicate_tickets(
  double precision,
  double precision,
  double precision,
  vector,
  double precision
);

CREATE OR REPLACE FUNCTION public.find_duplicate_tickets(
  p_lat double precision,
  p_lng double precision,
  p_radius_m double precision DEFAULT 50,
  p_embedding vector(768) DEFAULT NULL,
  p_threshold double precision DEFAULT 0.78
)
RETURNS TABLE (
  id uuid,
  ticket_code text,
  title text,
  description text,
  photo_data_url text,
  address text,
  status text,
  severity text,
  routed_entity_name text,
  upvotes integer,
  distance_m double precision,
  similarity double precision,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  WITH pt AS (
    SELECT ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography AS g
  )
  SELECT
    t.id,
    t.ticket_code,
    t.title,
    t.description,
    t.photo_data_url,
    t.address,
    t.status,
    t.severity,
    t.routed_entity_name,
    t.upvotes,
    ST_Distance(t.location, pt.g) AS distance_m,
    CASE
      WHEN p_embedding IS NULL OR t.embedding IS NULL THEN 0.0
      ELSE 1 - (t.embedding <=> p_embedding)
    END AS similarity,
    t.created_at
  FROM public.tickets t
  CROSS JOIN pt
  WHERE t.status <> 'resolved'
    AND ST_DWithin(t.location, pt.g, p_radius_m)
    AND (
      p_embedding IS NULL
      OR t.embedding IS NULL
      OR (1 - (t.embedding <=> p_embedding)) >= p_threshold
    )
  ORDER BY similarity DESC, distance_m ASC
  LIMIT 5;
$$;

-- 4. Update merge_ticket_evidence with automatic priority escalation on corroboration
CREATE OR REPLACE FUNCTION public.merge_ticket_evidence(
  p_ticket_id uuid,
  p_photo_data_url text DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS public.tickets
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_ticket public.tickets;
  v_entry jsonb;
BEGIN
  v_entry := jsonb_build_object(
    'added_at', now(),
    'note', COALESCE(NULLIF(trim(p_note), ''), 'Neighbor confirmed this issue'),
    'photo_data_url', p_photo_data_url
  );

  UPDATE public.tickets
  SET
    upvotes = upvotes + 1,
    severity = CASE
      WHEN (upvotes + 1) >= 3 THEN 'safety_hazard'
      WHEN (upvotes + 1) = 2 AND severity IN ('cosmetic', 'standard') THEN 'urgent'
      ELSE severity
    END,
    evidence_photos = CASE
      WHEN p_photo_data_url IS NOT NULL OR NULLIF(trim(COALESCE(p_note, '')), '') IS NOT NULL
        THEN evidence_photos || jsonb_build_array(v_entry)
      ELSE evidence_photos
    END,
    updated_at = now()
  WHERE id = p_ticket_id
  RETURNING * INTO v_ticket;

  IF v_ticket.id IS NULL THEN
    RAISE EXCEPTION 'Ticket not found: %', p_ticket_id;
  END IF;

  RETURN v_ticket;
END;
$$;

-- 5. Update upvote_ticket with automatic priority escalation
CREATE OR REPLACE FUNCTION public.upvote_ticket(p_ticket_id uuid)
RETURNS public.tickets
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_ticket public.tickets;
BEGIN
  UPDATE public.tickets
  SET
    upvotes = upvotes + 1,
    severity = CASE
      WHEN (upvotes + 1) >= 3 THEN 'safety_hazard'
      WHEN (upvotes + 1) = 2 AND severity IN ('cosmetic', 'standard') THEN 'urgent'
      ELSE severity
    END,
    updated_at = now()
  WHERE id = p_ticket_id
  RETURNING * INTO v_ticket;

  IF v_ticket.id IS NULL THEN
    RAISE EXCEPTION 'Ticket not found: %', p_ticket_id;
  END IF;

  RETURN v_ticket;
END;
$$;

-- 6. Update insert_ticket_with_location with optional ops/redaction/reporter fields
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
  p_redaction_count integer DEFAULT 0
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
    redaction_count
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
    COALESCE(p_redaction_count, 0)
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- 7. User roles, agency profiles, and invite table for scoped /admin access
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'user_role' AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.user_role AS ENUM ('resident', 'gov_admin', 'hoa_admin', 'super_admin');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text,
  role public.user_role NOT NULL DEFAULT 'resident',
  jurisdiction_key text,
  verified_agency boolean NOT NULL DEFAULT false,
  requested_org text,
  domain_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token text NOT NULL UNIQUE,
  email text NOT NULL,
  jurisdiction_key text NOT NULL,
  role public.user_role NOT NULL DEFAULT 'gov_admin',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agency_access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  full_name text,
  organization text NOT NULL,
  jurisdiction_key text NOT NULL,
  role_requested public.user_role NOT NULL DEFAULT 'gov_admin',
  domain_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending_review',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agency_access_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own profile" ON public.profiles;
CREATE POLICY "Users can read own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Scoped admins can update tickets" ON public.tickets;
CREATE POLICY "Scoped admins can update tickets"
  ON public.tickets FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.verified_agency = true
        AND (p.role = 'super_admin' OR p.jurisdiction_key = tickets.jurisdiction_key)
    )
  );
