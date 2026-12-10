-- SmartMatch Campus - Idempotent & Migration-Safe Supabase Schema
-- Safe to run on an empty database OR on a database with existing tables.
-- Preserves existing tables and data; adds any missing columns, constraints, RLS policies, and storage bucket.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. PROFILES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT 'Campus Student',
  email text NOT NULL DEFAULT '',
  student_id text,
  department text,
  phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name text NOT NULL DEFAULT 'Campus Student';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS student_id text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS department text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Backfill profiles for any existing auth.users rows safely
DO $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  SELECT
    u.id,
    COALESCE(NULLIF(u.raw_user_meta_data->>'full_name', ''), split_part(COALESCE(u.email, 'student@campus.edu'), '@', 1)),
    COALESCE(u.email, u.id::text || '@campus.local')
  FROM auth.users u
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN others THEN
  NULL;
END $$;

-- ============================================================================
-- 2. ITEMS TABLE (Lost & Found Reports)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'lost',
  title text NOT NULL DEFAULT 'Untitled Item',
  category text NOT NULL DEFAULT 'Other',
  description text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT 'Unknown',
  location text NOT NULL DEFAULT 'Campus',
  item_date date NOT NULL DEFAULT CURRENT_DATE,
  image_url text,
  verification_prompt text,
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.items ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'lost';
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT 'Untitled Item';
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'Other';
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '';
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS color text NOT NULL DEFAULT 'Unknown';
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS location text NOT NULL DEFAULT 'Campus';
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS item_date date NOT NULL DEFAULT CURRENT_DATE;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS image_url text;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS verification_prompt text;
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'open';
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.items ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Safely migrate legacy column names if an earlier table used different names
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='items' AND column_name='item_type') THEN
    EXECUTE 'UPDATE public.items SET type = LOWER(item_type) WHERE item_type IS NOT NULL AND (type IS NULL OR type = ''lost'')';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='items' AND column_name='report_type') THEN
    EXECUTE 'UPDATE public.items SET type = LOWER(report_type) WHERE report_type IS NOT NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='items' AND column_name='item_name') THEN
    EXECUTE 'UPDATE public.items SET title = item_name WHERE item_name IS NOT NULL AND title = ''Untitled Item''';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='items' AND column_name='name') THEN
    EXECUTE 'UPDATE public.items SET title = name WHERE name IS NOT NULL AND title = ''Untitled Item''';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='items' AND column_name='reporter_id') THEN
    EXECUTE 'UPDATE public.items SET user_id = reporter_id WHERE user_id IS NULL AND reporter_id IS NOT NULL';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='items' AND column_name='owner_id') THEN
    EXECUTE 'UPDATE public.items SET user_id = owner_id WHERE user_id IS NULL AND owner_id IS NOT NULL';
  END IF;
END $$;

-- Ensure FK constraint name expected by API joins points to public.profiles(id)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'items_user_id_fkey'
      AND conrelid = 'public.items'::regclass
      AND confrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.items DROP CONSTRAINT IF EXISTS items_user_id_fkey;
    ALTER TABLE public.items
      ADD CONSTRAINT items_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_items_user_id ON public.items(user_id);
CREATE INDEX IF NOT EXISTS idx_items_type_status ON public.items(type, status);
CREATE INDEX IF NOT EXISTS idx_items_category ON public.items(category);
CREATE INDEX IF NOT EXISTS idx_items_created_at ON public.items(created_at DESC);

-- ============================================================================
-- 3. MATCHES TABLE (AI-Suggested Lost <-> Found Pairs)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_item_id uuid NOT NULL,
  found_item_id uuid NOT NULL,
  confidence_score integer NOT NULL DEFAULT 0,
  ai_explanation text NOT NULL DEFAULT '',
  verification_note text NOT NULL DEFAULT 'AI match suggestion only. Ownership verification is required before handover.',
  status text NOT NULL DEFAULT 'suggested',
  reviewed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS lost_item_id uuid;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS found_item_id uuid;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS confidence_score integer NOT NULL DEFAULT 0;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS ai_explanation text NOT NULL DEFAULT '';
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS verification_note text NOT NULL DEFAULT 'AI match suggestion only. Ownership verification is required before handover.';
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'suggested';
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS reviewed_by uuid;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'matches_lost_item_id_fkey' AND conrelid = 'public.matches'::regclass
  ) THEN
    ALTER TABLE public.matches
      ADD CONSTRAINT matches_lost_item_id_fkey
      FOREIGN KEY (lost_item_id) REFERENCES public.items(id) ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'matches_found_item_id_fkey' AND conrelid = 'public.matches'::regclass
  ) THEN
    ALTER TABLE public.matches
      ADD CONSTRAINT matches_found_item_id_fkey
      FOREIGN KEY (found_item_id) REFERENCES public.items(id) ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'matches_lost_found_unique' AND conrelid = 'public.matches'::regclass
  ) THEN
    BEGIN
      ALTER TABLE public.matches
        ADD CONSTRAINT matches_lost_found_unique UNIQUE (lost_item_id, found_item_id);
    EXCEPTION WHEN duplicate_table OR others THEN
      NULL;
    END;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_matches_lost_item ON public.matches(lost_item_id);
CREATE INDEX IF NOT EXISTS idx_matches_found_item ON public.matches(found_item_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON public.matches(status);

-- ============================================================================
-- 4. RECOVERIES TABLE (Ownership Verification & Handover Tracking)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.recoveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL,
  match_id uuid,
  claimant_id uuid NOT NULL,
  finder_id uuid NOT NULL,
  verification_question text NOT NULL DEFAULT '',
  verification_answer text NOT NULL DEFAULT '',
  additional_proof text,
  handover_location text,
  status text NOT NULL DEFAULT 'requested',
  reviewer_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS item_id uuid;
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS match_id uuid;
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS claimant_id uuid;
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS finder_id uuid;
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS verification_question text NOT NULL DEFAULT '';
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS verification_answer text NOT NULL DEFAULT '';
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS additional_proof text;
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS handover_location text;
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'requested';
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS reviewer_notes text;
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.recoveries ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'recoveries_item_id_fkey' AND conrelid = 'public.recoveries'::regclass
  ) THEN
    ALTER TABLE public.recoveries
      ADD CONSTRAINT recoveries_item_id_fkey
      FOREIGN KEY (item_id) REFERENCES public.items(id) ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'recoveries_claimant_id_fkey'
      AND conrelid = 'public.recoveries'::regclass
      AND confrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.recoveries DROP CONSTRAINT IF EXISTS recoveries_claimant_id_fkey;
    ALTER TABLE public.recoveries
      ADD CONSTRAINT recoveries_claimant_id_fkey
      FOREIGN KEY (claimant_id) REFERENCES public.profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'recoveries_finder_id_fkey'
      AND conrelid = 'public.recoveries'::regclass
      AND confrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.recoveries DROP CONSTRAINT IF EXISTS recoveries_finder_id_fkey;
    ALTER TABLE public.recoveries
      ADD CONSTRAINT recoveries_finder_id_fkey
      FOREIGN KEY (finder_id) REFERENCES public.profiles(id) ON DELETE CASCADE NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_recoveries_item_id ON public.recoveries(item_id);
CREATE INDEX IF NOT EXISTS idx_recoveries_claimant ON public.recoveries(claimant_id);
CREATE INDEX IF NOT EXISTS idx_recoveries_finder ON public.recoveries(finder_id);

-- ============================================================================
-- 5. NOTIFICATIONS TABLE (In-App Match & Recovery Alerts)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'system',
  title text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  related_item_id uuid REFERENCES public.items(id) ON DELETE CASCADE,
  related_match_id uuid REFERENCES public.matches(id) ON DELETE CASCADE,
  related_recovery_id uuid REFERENCES public.recoveries(id) ON DELETE CASCADE,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS type text NOT NULL DEFAULT 'system';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS title text NOT NULL DEFAULT '';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS message text NOT NULL DEFAULT '';
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS related_item_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS related_match_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS related_recovery_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS is_read boolean NOT NULL DEFAULT false;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON public.notifications(user_id, is_read, created_at DESC);

-- ============================================================================
-- 6. TRIGGERS (updated_at & auto-create profile on signup)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_items_updated_at ON public.items;
CREATE TRIGGER trg_items_updated_at BEFORE UPDATE ON public.items FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_matches_updated_at ON public.matches;
CREATE TRIGGER trg_matches_updated_at BEFORE UPDATE ON public.matches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_recoveries_updated_at ON public.recoveries;
CREATE TRIGGER trg_recoveries_updated_at BEFORE UPDATE ON public.recoveries FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, student_id, department)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'student_id', ''),
    NULLIF(NEW.raw_user_meta_data->>'department', '')
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 7. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recoveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
CREATE POLICY "profiles_select_authenticated" ON public.profiles
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "items_select_authenticated" ON public.items;
CREATE POLICY "items_select_authenticated" ON public.items
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "items_insert_own" ON public.items;
CREATE POLICY "items_insert_own" ON public.items
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "items_update_own" ON public.items;
CREATE POLICY "items_update_own" ON public.items
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "items_delete_own" ON public.items;
CREATE POLICY "items_delete_own" ON public.items
  FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "matches_select_participants" ON public.matches;
CREATE POLICY "matches_select_participants" ON public.matches
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.items i
      WHERE (i.id = matches.lost_item_id OR i.id = matches.found_item_id)
        AND i.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "matches_update_participants" ON public.matches;
CREATE POLICY "matches_update_participants" ON public.matches
  FOR UPDATE TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.items i
      WHERE (i.id = matches.lost_item_id OR i.id = matches.found_item_id)
        AND i.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "recoveries_select_participants" ON public.recoveries;
CREATE POLICY "recoveries_select_participants" ON public.recoveries
  FOR SELECT TO authenticated USING (auth.uid() = claimant_id OR auth.uid() = finder_id);

DROP POLICY IF EXISTS "recoveries_insert_claimant" ON public.recoveries;
CREATE POLICY "recoveries_insert_claimant" ON public.recoveries
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = claimant_id AND claimant_id <> finder_id);

DROP POLICY IF EXISTS "recoveries_update_participants" ON public.recoveries;
CREATE POLICY "recoveries_update_participants" ON public.recoveries
  FOR UPDATE TO authenticated USING (auth.uid() = claimant_id OR auth.uid() = finder_id);

DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- 8. SUPABASE STORAGE BUCKET: item-images
-- ============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('item-images', 'item-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "item_images_public_read" ON storage.objects;
CREATE POLICY "item_images_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'item-images');

DROP POLICY IF EXISTS "item_images_auth_upload" ON storage.objects;
CREATE POLICY "item_images_auth_upload" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'item-images');

DROP POLICY IF EXISTS "item_images_owner_delete" ON storage.objects;
CREATE POLICY "item_images_owner_delete" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'item-images' AND auth.uid() = owner);

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';