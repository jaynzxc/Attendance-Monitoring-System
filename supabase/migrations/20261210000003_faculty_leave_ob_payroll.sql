-- Bestlink College of the Philippines Attendance Monitoring System (AMS)
-- Subsystem of SMS 1 (School Management System)
-- Migration: Credit approved Faculty Leave & Official Business (OB) as Paid Excused in attendance_summary
-- Reference: docs/PRD.md, docs/WORKFLOW.md, docs/Security.md

CREATE OR REPLACE FUNCTION public.fn_review_excuse_slip(
  p_slip_id UUID,
  p_action TEXT,
  p_reviewer_notes TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slip RECORD;
  v_actor_role TEXT := auth_role();
  v_clean_action TEXT := lower(trim(COALESCE(p_action, '')));
  v_day DATE;
BEGIN
  IF v_actor_role NOT IN ('super_admin', 'admin', 'staff', 'teacher', 'faculty') THEN
    RAISE EXCEPTION 'Unauthorized to review excuse slips';
  END IF;

  IF v_clean_action NOT IN ('approved', 'rejected', 'pending') THEN
    RAISE EXCEPTION 'Invalid action. Must be approved, rejected, or pending.';
  END IF;

  SELECT * INTO v_slip FROM public.excuse_slips WHERE id = p_slip_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found.';
  END IF;

  UPDATE public.excuse_slips
  SET
    status = v_clean_action,
    reviewed_by = auth.uid(),
    reviewed_at = CASE WHEN v_clean_action = 'pending' THEN NULL ELSE now() END
  WHERE id = p_slip_id;

  -- When approved, upsert attendance_summary across the entire date range as 'excused'
  -- so Faculty Leave / Official Business (OB) is credited as paid even without an RFID/QR tap.
  IF v_clean_action = 'approved' THEN
    v_day := v_slip.date_from;
    WHILE v_day <= COALESCE(v_slip.date_to, v_slip.date_from) LOOP
      INSERT INTO public.attendance_summary (user_id, summary_date, status, minutes_late)
      VALUES (v_slip.student_id, v_day, 'excused', 0)
      ON CONFLICT (user_id, summary_date) DO UPDATE
        SET status = 'excused';
      v_day := v_day + 1;
    END LOOP;
  END IF;

  INSERT INTO public.audit_log (actor_id, action, table_name, record_id, details)
  VALUES (
    auth.uid(),
    'review_excuse_slip',
    'excuse_slips',
    p_slip_id,
    json_build_object(
      'user_id', v_slip.student_id,
      'request_type', v_slip.request_type,
      'decision', v_clean_action,
      'notes', COALESCE(p_reviewer_notes, ''),
      'date_from', v_slip.date_from,
      'date_to', v_slip.date_to
    )
  );

  RETURN json_build_object('success', true, 'status', v_clean_action);
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_review_excuse_slip(UUID, TEXT, TEXT) TO authenticated, service_role;
