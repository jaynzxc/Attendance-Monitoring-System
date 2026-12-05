-- Bestlink College of the Philippines Attendance Monitoring System (AMS)
-- Subsystem of SMS 1 (School Management System)
-- Migration: Add Data Privacy Act (RA 10173) consent timestamp to users & RPC
-- Reference: docs/Security.md, docs/PRD.md

-- 1. Add dpa_consented_at column to public.users
ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS dpa_consented_at TIMESTAMPTZ;

-- 2. RPC to record DPA consent timestamp for the authenticated user
CREATE OR REPLACE FUNCTION public.fn_record_dpa_consent()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ts TIMESTAMPTZ := now();
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  UPDATE public.users
  SET dpa_consented_at = COALESCE(dpa_consented_at, v_ts)
  WHERE id = v_uid;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'User record not found');
  END IF;

  RETURN jsonb_build_object('success', true, 'dpa_consented_at', v_ts);
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_record_dpa_consent() TO authenticated, service_role;
