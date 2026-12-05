-- Bestlink College of the Philippines Attendance Monitoring System (AMS)
-- Migration: Add Monitoring Officer (Classroom Roving Inspector) table, RLS & login alias
-- Reference: docs/PRD.md §3, §4.11 & §7, docs/Security.md

-- 1. Update login email resolver to support monitoring aliases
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
     OR (role = 'monitoring' AND lower(trim(p_identifier)) IN ('monitoring', 'proctor', 'inspector'))
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.fn_resolve_login_email(text) TO anon, authenticated, service_role;

-- 2. Room Inspections table (FR-11.4 & FR-11.5)
CREATE TABLE IF NOT EXISTS public.room_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  inspector_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  section_id uuid REFERENCES public.sections(id) ON DELETE SET NULL,
  room_label text NOT NULL,
  enrolled_count int NOT NULL DEFAULT 0,
  scanned_count int NOT NULL DEFAULT 0,
  physical_headcount int NOT NULL DEFAULT 0,
  faculty_present boolean NOT NULL DEFAULT true,
  notes text,
  inspected_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.room_inspections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "room_inspections_monitoring_insert" ON public.room_inspections;
CREATE POLICY "room_inspections_monitoring_insert" ON public.room_inspections
FOR INSERT WITH CHECK (
  auth_role() IN ('monitoring', 'admin', 'super_admin')
  AND inspector_id = auth.uid()
);

DROP POLICY IF EXISTS "room_inspections_read" ON public.room_inspections;
CREATE POLICY "room_inspections_read" ON public.room_inspections
FOR SELECT USING (
  auth_role() IN ('monitoring', 'admin', 'super_admin', 'acad_official')
);

-- 3. Monitoring Officer read-only policies across operational tables
DROP POLICY IF EXISTS "users_monitoring_read" ON public.users;
CREATE POLICY "users_monitoring_read" ON public.users
FOR SELECT USING (auth_role() = 'monitoring');

DROP POLICY IF EXISTS "student_sections_monitoring_read" ON public.student_sections;
CREATE POLICY "student_sections_monitoring_read" ON public.student_sections
FOR SELECT USING (auth_role() = 'monitoring');

DROP POLICY IF EXISTS "logs_monitoring_read" ON public.attendance_logs;
CREATE POLICY "logs_monitoring_read" ON public.attendance_logs
FOR SELECT USING (auth_role() = 'monitoring');

DROP POLICY IF EXISTS "devices_monitoring_read" ON public.scan_devices;
CREATE POLICY "devices_monitoring_read" ON public.scan_devices
FOR SELECT USING (auth_role() = 'monitoring');
