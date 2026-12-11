-- Bestlink College of the Philippines Attendance Monitoring System (AMS)
-- Subsystem of SMS 1 (School Management System)
-- Migration: Add Leave / Official Business (OB) types to excuse_slips and create attendance_disputes workflow
-- Reference: docs/PRD.md, docs/Security.md, docs/DATA.md

-- 1. Extend excuse_slips with request_type ('excuse', 'leave', 'official_business')
ALTER TABLE public.excuse_slips
ADD COLUMN IF NOT EXISTS request_type TEXT NOT NULL DEFAULT 'excuse'
  CHECK (request_type IN ('excuse', 'leave', 'official_business'));

-- Allow any authenticated user (student, teacher, staff) to submit their own Excuse/Leave/OB request
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'excuse_slips' AND policyname = 'excuse_slips_insert_own'
  ) THEN
    CREATE POLICY excuse_slips_insert_own
      ON public.excuse_slips FOR INSERT
      WITH CHECK (student_id = auth.uid());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'excuse_slips' AND policyname = 'excuse_slips_select_own'
  ) THEN
    CREATE POLICY excuse_slips_select_own
      ON public.excuse_slips FOR SELECT
      USING (student_id = auth.uid());
  END IF;
END $$;

-- 2. Create attendance_disputes table
CREATE TABLE IF NOT EXISTS public.attendance_disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  attendance_log_id UUID REFERENCES public.attendance_logs(id) ON DELETE SET NULL,
  dispute_date DATE NOT NULL,
  dispute_type TEXT NOT NULL DEFAULT 'wrong_status'
    CHECK (dispute_type IN ('missed_scan', 'wrong_status', 'device_error', 'other')),
  requested_status TEXT NOT NULL DEFAULT 'present'
    CHECK (requested_status IN ('present', 'excused')),
  reason TEXT NOT NULL,
  attachment_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES public.users(id),
  reviewer_notes TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_attendance_disputes_user
  ON public.attendance_disputes (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_disputes_status
  ON public.attendance_disputes (status, created_at DESC);

ALTER TABLE public.attendance_disputes ENABLE ROW LEVEL SECURITY;

-- 3. RLS policies for attendance_disputes
DROP POLICY IF EXISTS attendance_disputes_select_own ON public.attendance_disputes;
CREATE POLICY attendance_disputes_select_own
  ON public.attendance_disputes FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS attendance_disputes_insert_own ON public.attendance_disputes;
CREATE POLICY attendance_disputes_insert_own
  ON public.attendance_disputes FOR INSERT
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS attendance_disputes_staff_admin_all ON public.attendance_disputes;
CREATE POLICY attendance_disputes_staff_admin_all
  ON public.attendance_disputes FOR ALL
  USING (auth_role() IN ('super_admin', 'admin', 'staff', 'acad_official'))
  WITH CHECK (auth_role() IN ('super_admin', 'admin', 'staff'));

DROP POLICY IF EXISTS attendance_disputes_teacher_select ON public.attendance_disputes;
CREATE POLICY attendance_disputes_teacher_select
  ON public.attendance_disputes FOR SELECT
  USING (
    auth_role() IN ('teacher', 'faculty')
    AND (
      user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.student_sections ss
        JOIN public.teacher_sections ts ON ts.section_id = ss.section_id
        WHERE ss.student_id = attendance_disputes.user_id
          AND ts.teacher_id = auth.uid()
      )
    )
  );

-- 4. Transactional RPC to review an attendance dispute and apply correction atomically
CREATE OR REPLACE FUNCTION public.fn_review_attendance_dispute(
  p_dispute_id UUID,
  p_action TEXT,
  p_reviewer_notes TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reviewer_id UUID := auth.uid();
  v_reviewer_role TEXT := auth_role();
  v_dispute RECORD;
  v_clean_action TEXT := lower(trim(COALESCE(p_action, '')));
BEGIN
  IF v_reviewer_id IS NULL OR v_reviewer_role NOT IN ('super_admin', 'admin', 'staff', 'teacher', 'faculty') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized to review attendance disputes.');
  END IF;

  IF v_clean_action NOT IN ('approved', 'rejected') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid action. Must be approved or rejected.');
  END IF;

  SELECT * INTO v_dispute
  FROM public.attendance_disputes
  WHERE id = p_dispute_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Dispute record not found.');
  END IF;

  IF v_dispute.status <> 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Dispute has already been reviewed.');
  END IF;

  UPDATE public.attendance_disputes
  SET
    status = v_clean_action,
    reviewed_by = v_reviewer_id,
    reviewer_notes = NULLIF(trim(COALESCE(p_reviewer_notes, '')), ''),
    reviewed_at = now()
  WHERE id = p_dispute_id;

  IF v_clean_action = 'approved' THEN
    IF v_dispute.attendance_log_id IS NOT NULL THEN
      UPDATE public.attendance_logs
      SET status = v_dispute.requested_status
      WHERE id = v_dispute.attendance_log_id;
    END IF;

    UPDATE public.attendance_summary
    SET status = v_dispute.requested_status
    WHERE user_id = v_dispute.user_id
      AND summary_date = v_dispute.dispute_date;
  END IF;

  INSERT INTO public.audit_log (actor_id, action, target_table, target_id, details)
  VALUES (
    v_reviewer_id,
    'dispute_' || v_clean_action,
    'attendance_disputes',
    p_dispute_id,
    jsonb_build_object(
      'user_id', v_dispute.user_id,
      'dispute_date', v_dispute.dispute_date,
      'requested_status', v_dispute.requested_status,
      'notes', COALESCE(p_reviewer_notes, '')
    )
  );

  RETURN jsonb_build_object('success', true, 'status', v_clean_action);
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_review_attendance_dispute(UUID, TEXT, TEXT) TO authenticated, service_role;
