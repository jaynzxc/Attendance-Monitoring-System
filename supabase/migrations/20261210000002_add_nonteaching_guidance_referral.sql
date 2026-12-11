-- Bestlink College of the Philippines Attendance Monitoring System (AMS)
-- Subsystem of SMS 1 (School Management System)
-- Migration: Add non_teaching role and guidance_referrals table for Student -> Guidance/Prefect escalation
-- Reference: docs/PRD.md, docs/Security.md, docs/DATA.md

-- 1. Update users_role_check to include 'non_teaching'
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
  CHECK (role IN ('super_admin', 'admin', 'staff', 'acad_official', 'monitoring', 'teacher', 'faculty', 'non_teaching', 'student'));

-- 2. Create guidance_referrals table for Student -> Guidance / Prefect escalation
CREATE TABLE IF NOT EXISTS public.guidance_referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referred_by UUID REFERENCES public.users(id),
  referral_target TEXT NOT NULL DEFAULT 'guidance' CHECK (referral_target IN ('guidance', 'prefect')),
  late_count INT NOT NULL DEFAULT 0,
  absent_count INT NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_guidance_referrals_student
  ON public.guidance_referrals (student_id, created_at DESC);

ALTER TABLE public.guidance_referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS guidance_referrals_select_own ON public.guidance_referrals;
CREATE POLICY guidance_referrals_select_own
  ON public.guidance_referrals FOR SELECT
  USING (student_id = auth.uid());

DROP POLICY IF EXISTS guidance_referrals_officials_all ON public.guidance_referrals;
CREATE POLICY guidance_referrals_officials_all
  ON public.guidance_referrals FOR ALL
  USING (auth_role() IN ('super_admin', 'admin', 'acad_official', 'staff'))
  WITH CHECK (auth_role() IN ('super_admin', 'admin', 'acad_official', 'staff'));
