-- CivicRoute Migration 006: Server-side one-confirmation-per-ticket deduplication
-- Prevents double voting via page refresh, double-click races, cleared cookies, or incognito.

SET search_path = public, extensions;

CREATE TABLE IF NOT EXISTS public.ticket_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  voter_key text NOT NULL,
  fingerprint_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ticket_id, voter_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ticket_confirmations_ticket_fp
  ON public.ticket_confirmations (ticket_id, fingerprint_hash)
  WHERE fingerprint_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ticket_confirmations_voter
  ON public.ticket_confirmations (voter_key);

CREATE INDEX IF NOT EXISTS idx_ticket_confirmations_fp
  ON public.ticket_confirmations (fingerprint_hash)
  WHERE fingerprint_hash IS NOT NULL;

ALTER TABLE public.ticket_confirmations ENABLE ROW LEVEL SECURITY;

-- Atomic PL/pgSQL RPC: checks existing vote by voter_key OR fingerprint_hash,
-- inserts inside the same transaction, and increments upvotes at most once.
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
  RETURNING * INTO v_updated_ticket;

  RETURN QUERY SELECT false, to_jsonb(v_updated_ticket);
END;
$$;
