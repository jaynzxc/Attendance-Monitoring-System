-- Bestlink College of the Philippines Attendance Monitoring System (AMS)
-- Migration: Add Academic Official (Deans, Program Heads, VP Academics) RLS & login alias
-- Reference: docs/PRD.md §3, §4.12 & §7, docs/Security.md

-- 1. Update login email resolver to support acad_official aliases
CREATE OR REPLACE FUNCTION public.fn_resolve_login_email(p_identifier text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT email
  FROM public.users
  WHERE student_number ILIKE trim(p_identifier)
     OR employee_number ILIKE trim(p_identifier)
     OR (role = 'admin' AND lower(trim(p_identifier)) IN ('admin', 'administrator', 'registrar'))
     OR (role = 'super_admin' AND lower(trim(p_identifier)) IN ('super_admin', 'superadmin', 'mis'))
     OR (role = 'staff' AND lower(trim(p_identifier)) IN ('staff', 'clerk'))
     OR (role = 'acad_official' AND lower(trim(p_identifier)) IN ('acad_official', 'dean', 'vp_acad'))
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.fn_resolve_login_email(text) TO anon, authenticated, service_role;

-- 2. Academic Official read-only executive oversight policies
DROP POLICY IF EXISTS "users_acad_official_read" ON public.users;
CREATE POLICY "users_acad_official_read" ON public.users
FOR SELECT USING (auth_role() = 'acad_official');

DROP POLICY IF EXISTS "student_sections_acad_official_read" ON public.student_sections;
CREATE POLICY "student_sections_acad_official_read" ON public.student_sections
FOR SELECT USING (auth_role() = 'acad_official');

DROP POLICY IF EXISTS "logs_acad_official_read" ON public.attendance_logs;
CREATE POLICY "logs_acad_official_read" ON public.attendance_logs
FOR SELECT USING (auth_role() = 'acad_official');

DROP POLICY IF EXISTS "summary_acad_official_read" ON public.attendance_summary;
CREATE POLICY "summary_acad_official_read" ON public.attendance_summary
FOR SELECT USING (auth_role() = 'acad_official');

DROP POLICY IF EXISTS "slips_acad_official_read" ON public.excuse_slips;
CREATE POLICY "slips_acad_official_read" ON public.excuse_slips
FOR SELECT USING (auth_role() = 'acad_official');

DROP POLICY IF EXISTS "qualifications_acad_official_read" ON public.award_qualifications;
CREATE POLICY "qualifications_acad_official_read" ON public.award_qualifications
FOR SELECT USING (auth_role() = 'acad_official');
