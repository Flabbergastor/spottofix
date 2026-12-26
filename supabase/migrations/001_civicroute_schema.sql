-- CivicRoute Schema: PostGIS Boundaries + pgvector Policy RAG + Semantic Deduplication
-- Run this migration first in the Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

SET search_path = public, extensions;

-- 1. Jurisdiction boundary polygons for deterministic Stage 0 ST_Contains lookup
CREATE TABLE IF NOT EXISTS public.jurisdiction_boundaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  entity_type text NOT NULL CHECK (entity_type IN ('city_311', 'county_311', 'hoa', 'state_dot', 'utility')),
  priority integer NOT NULL DEFAULT 50,
  contact_channel text NOT NULL CHECK (contact_channel IN ('open311_json', 'hoa_ccr_email', 'utility_dot_report')),
  contact_endpoint text NOT NULL,
  open311_jurisdiction_id text,
  is_demo_seeded boolean NOT NULL DEFAULT false,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  geom geometry(MultiPolygon, 4326) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jurisdiction_boundaries_geom
  ON public.jurisdiction_boundaries
  USING GIST (geom);

CREATE INDEX IF NOT EXISTS idx_jurisdiction_boundaries_entity_type
  ON public.jurisdiction_boundaries (entity_type);

-- 2. Ordinance, state code, utility tariff, and HOA CC&R excerpts for pgvector RAG
CREATE TABLE IF NOT EXISTS public.policy_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL CHECK (entity_type IN ('city_311', 'county_311', 'hoa', 'state_dot', 'utility')),
  jurisdiction_name text NOT NULL,
  code_ref text NOT NULL UNIQUE,
  title text NOT NULL,
  content text NOT NULL,
  embedding vector(768) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_policy_documents_embedding
  ON public.policy_documents
  USING hnsw (embedding vector_cosine_ops);

-- 3. Reported civic tickets with geography point + embedding for ST_DWithin + cosine dedupe
CREATE TABLE IF NOT EXISTS public.tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_code text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'dispatched' CHECK (status IN ('dispatched', 'needs_verification', 'acknowledged', 'resolved')),
  title text NOT NULL,
  description text NOT NULL,
  photo_data_url text,
  evidence_photos jsonb NOT NULL DEFAULT '[]'::jsonb,
  address text NOT NULL,
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  location geography(Point, 4326) NOT NULL,
  defect_category text NOT NULL,
  asset_type text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('safety_hazard', 'urgent', 'standard', 'cosmetic')),
  confidence double precision NOT NULL,
  routed_entity_name text NOT NULL,
  routed_entity_type text NOT NULL,
  routing_reason text NOT NULL,
  cited_clauses jsonb NOT NULL DEFAULT '[]'::jsonb,
  competing_jurisdictions jsonb NOT NULL DEFAULT '[]'::jsonb,
  verification_reason text,
  dispatch_format text NOT NULL,
  dispatch_payload jsonb NOT NULL,
  spatial_matches jsonb NOT NULL DEFAULT '[]'::jsonb,
  agent_trace jsonb NOT NULL DEFAULT '[]'::jsonb,
  embedding vector(768),
  upvotes integer NOT NULL DEFAULT 1,
  is_sample_demo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tickets_location
  ON public.tickets
  USING GIST (location);

CREATE INDEX IF NOT EXISTS idx_tickets_embedding
  ON public.tickets
  USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS idx_tickets_status_created
  ON public.tickets (status, created_at DESC);

-- 4. Dispatch outbox ledger
CREATE TABLE IF NOT EXISTS public.dispatch_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  channel text NOT NULL,
  recipient text NOT NULL,
  delivery_mode text NOT NULL CHECK (delivery_mode IN ('brevo_live', 'resend_live', 'simulated_outbox')),
  status text NOT NULL DEFAULT 'delivered',
  payload jsonb NOT NULL,
  external_id text,
  sent_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dispatch_logs_sent_at
  ON public.dispatch_logs (sent_at DESC);

-- Helper RPC 1: Deterministic PostGIS containment + edge proximity check
-- Returns every containing polygon and any polygon within p_edge_buffer_m meters,
-- plus exact distance to the polygon boundary line to detect curb-edge ambiguity.
CREATE OR REPLACE FUNCTION public.lookup_jurisdictions_at_point(
  p_lat double precision,
  p_lng double precision,
  p_edge_buffer_m double precision DEFAULT 25
)
RETURNS TABLE (
  id uuid,
  name text,
  entity_type text,
  priority integer,
  contact_channel text,
  contact_endpoint text,
  open311_jurisdiction_id text,
  is_demo_seeded boolean,
  metadata jsonb,
  is_contained boolean,
  distance_m double precision,
  boundary_edge_distance_m double precision
)
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  WITH pt AS (
    SELECT ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326) AS g
  )
  SELECT
    jb.id,
    jb.name,
    jb.entity_type,
    jb.priority,
    jb.contact_channel,
    jb.contact_endpoint,
    jb.open311_jurisdiction_id,
    jb.is_demo_seeded,
    jb.metadata,
    ST_Contains(jb.geom, pt.g) AS is_contained,
    ST_Distance(jb.geom::geography, pt.g::geography) AS distance_m,
    ST_Distance(ST_Boundary(jb.geom)::geography, pt.g::geography) AS boundary_edge_distance_m
  FROM public.jurisdiction_boundaries jb
  CROSS JOIN pt
  WHERE ST_Contains(jb.geom, pt.g)
     OR ST_DWithin(jb.geom::geography, pt.g::geography, p_edge_buffer_m)
  ORDER BY is_contained DESC, jb.priority DESC, distance_m ASC;
$$;

-- Helper RPC 2: pgvector cosine similarity search over municipal ordinances & HOA CC&Rs
CREATE OR REPLACE FUNCTION public.match_policy_documents(
  p_embedding vector(768),
  p_entity_types text[] DEFAULT NULL,
  p_limit integer DEFAULT 6
)
RETURNS TABLE (
  id uuid,
  entity_type text,
  jurisdiction_name text,
  code_ref text,
  title text,
  content text,
  similarity double precision
)
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  SELECT
    pd.id,
    pd.entity_type,
    pd.jurisdiction_name,
    pd.code_ref,
    pd.title,
    pd.content,
    1 - (pd.embedding <=> p_embedding) AS similarity
  FROM public.policy_documents pd
  WHERE p_entity_types IS NULL
     OR array_length(p_entity_types, 1) IS NULL
     OR pd.entity_type = ANY(p_entity_types)
  ORDER BY pd.embedding <=> p_embedding
  LIMIT p_limit;
$$;

-- Helper RPC 3: Spatial (ST_DWithin) + semantic (cosine) ticket deduplication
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

-- Helper RPC 4: Auto-merge duplicate report as upvote + optional evidence photo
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
    evidence_photos = CASE
      WHEN p_photo_data_url IS NOT NULL OR NULLIF(trim(COALESCE(p_note, '')), '') IS NOT NULL
        THEN evidence_photos || jsonb_build_array(v_entry)
      ELSE evidence_photos
    END
  WHERE id = p_ticket_id
  RETURNING * INTO v_ticket;

  IF v_ticket.id IS NULL THEN
    RAISE EXCEPTION 'Ticket not found: %', p_ticket_id;
  END IF;

  RETURN v_ticket;
END;
$$;

-- Helper RPC 5: Simple neighbor upvote increment
CREATE OR REPLACE FUNCTION public.upvote_ticket(p_ticket_id uuid)
RETURNS public.tickets
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_ticket public.tickets;
BEGIN
  UPDATE public.tickets
  SET upvotes = upvotes + 1
  WHERE id = p_ticket_id
  RETURNING * INTO v_ticket;

  IF v_ticket.id IS NULL THEN
    RAISE EXCEPTION 'Ticket not found: %', p_ticket_id;
  END IF;

  RETURN v_ticket;
END;
$$;

-- Helper RPC 6: Export PostGIS boundary polygons as GeoJSON FeatureCollection for Leaflet
CREATE OR REPLACE FUNCTION public.get_boundaries_geojson()
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, extensions
AS $$
  SELECT jsonb_build_object(
    'type', 'FeatureCollection',
    'features', COALESCE(
      jsonb_agg(
        jsonb_build_object(
          'type', 'Feature',
          'id', jb.id,
          'properties', jsonb_build_object(
            'id', jb.id,
            'name', jb.name,
            'entity_type', jb.entity_type,
            'priority', jb.priority,
            'contact_channel', jb.contact_channel,
            'contact_endpoint', jb.contact_endpoint,
            'is_demo_seeded', jb.is_demo_seeded,
            'metadata', jb.metadata
          ),
          'geometry', ST_AsGeoJSON(jb.geom)::jsonb
        )
      ),
      '[]'::jsonb
    )
  )
  FROM public.jurisdiction_boundaries jb;
$$;

-- Helper RPC 7: Insert ticket cleanly using PostGIS ST_MakePoint geography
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
  p_is_sample_demo boolean DEFAULT false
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
    is_sample_demo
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
    p_is_sample_demo
  )
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;
