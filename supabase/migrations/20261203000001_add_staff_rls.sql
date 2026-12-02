-- Bestlink College of the Philippines Attendance Monitoring System (AMS)
-- Migration: Add Staff (Clerical / Office Assistant) RLS policies & login alias
-- Reference: docs/PRD.md §3 & §7, docs/Security.md

-- 1. Update login email resolver to support staff alias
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
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.fn_resolve_login_email(text) TO anon, authenticated, service_role;

-- 2. Staff read-only policies (zero delete/settings rights)
DROP POLICY IF EXISTS "users_staff_read" ON public.users;
CREATE POLICY "users_staff_read" ON public.users
FOR SELECT USING (auth_role() = 'staff');

DROP POLICY IF EXISTS "parent_contacts_staff_read" ON public.parent_contacts;
CREATE POLICY "parent_contacts_staff_read" ON public.parent_contacts
FOR SELECT USING (auth_role() = 'staff');

DROP POLICY IF EXISTS "logs_staff_read" ON public.attendance_logs;
CREATE POLICY "logs_staff_read" ON public.attendance_logs
FOR SELECT USING (auth_role() = 'staff');

DROP POLICY IF EXISTS "summary_staff_read" ON public.attendance_summary;
CREATE POLICY "summary_staff_read" ON public.attendance_summary
FOR SELECT USING (auth_role() = 'staff');

DROP POLICY IF EXISTS "student_sections_staff_read" ON public.student_sections;
CREATE POLICY "student_sections_staff_read" ON public.student_sections
FOR SELECT USING (auth_role() = 'staff');

DROP POLICY IF EXISTS "alerts_log_staff_read" ON public.alerts_log;
CREATE POLICY "alerts_log_staff_read" ON public.alerts_log
FOR SELECT USING (auth_role() = 'staff');

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'teacher_daily_attendance'
  ) THEN
    EXECUTE 'DROP POLICY IF EXISTS "teacher_daily_staff_read" ON public.teacher_daily_attendance';
    EXECUTE 'CREATE POLICY "teacher_daily_staff_read" ON public.teacher_daily_attendance FOR SELECT USING (auth_role() = ''staff'')';
  END IF;
END $$;

-- 3. Staff physical excuse slip intake (read + insert pending only, no approve/delete)
DROP POLICY IF EXISTS "slips_staff_read" ON public.excuse_slips;
CREATE POLICY "slips_staff_read" ON public.excuse_slips
FOR SELECT USING (auth_role() = 'staff');

DROP POLICY IF EXISTS "slips_staff_insert" ON public.excuse_slips;
CREATE POLICY "slips_staff_insert" ON public.excuse_slips
FOR INSERT WITH CHECK (
  auth_role() = 'staff'
  AND status = 'pending'
);
