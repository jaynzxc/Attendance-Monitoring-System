  -- Bestlink College of the Philippines Attendance Monitoring System (AMS)
  -- Migration: Add super_admin role support, RLS policies, and login resolution
  -- Reference: docs/PRD.md §3 & §7, docs/Security.md

  -- 1. Drop existing role check constraint(s) on public.users and recreate with super_admin
  DO $$
  DECLARE
    v_constraint_name text;
  BEGIN
    FOR v_constraint_name IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      WHERE nsp.nspname = 'public'
        AND rel.relname = 'users'
        AND con.contype = 'c'
        AND pg_get_constraintdef(con.oid) ILIKE '%role%'
    LOOP
      EXECUTE format('ALTER TABLE public.users DROP CONSTRAINT IF EXISTS %I', v_constraint_name);
    END LOOP;
  END $$;

  ALTER TABLE public.users
    ADD CONSTRAINT users_role_check
    CHECK (role IN ('super_admin', 'admin', 'staff', 'acad_official', 'monitoring', 'teacher', 'faculty', 'student'));

  -- 2. Update login email resolver to support super_admin aliases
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
    LIMIT 1;
  $$;

  GRANT EXECUTE ON FUNCTION public.fn_resolve_login_email(text) TO anon, authenticated, service_role;

  -- 3. Grant super_admin full RLS access across all core tables
  DO $$
  DECLARE
    v_tables text[] := ARRAY[
      'users',
      'parent_contacts',
      'sections',
      'student_sections',
      'teacher_sections',
      'rfid_cards',
      'qr_codes',
      'scan_devices',
      'attendance_logs',
      'attendance_summary',
      'holidays',
      'excuse_slips',
      'alerts_log',
      'award_periods',
      'award_qualifications',
      'audit_log',
      'attendance_sessions',
      'academic_schedules',
      'system_settings'
    ];
    v_tbl text;
    v_policy text;
  BEGIN
    FOREACH v_tbl IN ARRAY v_tables
    LOOP
      IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name = v_tbl
      ) THEN
        v_policy := v_tbl || '_super_admin_all';
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_policy, v_tbl);
        EXECUTE format(
          'CREATE POLICY %I ON public.%I FOR ALL USING (auth_role() = ''super_admin'') WITH CHECK (auth_role() = ''super_admin'')',
          v_policy,
          v_tbl
        );
      END IF;
    END LOOP;
  END $$;
