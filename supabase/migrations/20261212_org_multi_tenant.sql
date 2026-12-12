-- ============================================================================
-- 20261212_org_multi_tenant.sql
-- Strictly Additive Multi-Tenant B2B Workspace Schema & Teacher Review Columns
-- ============================================================================

-- 1. Organizations (Coaching Centers / Institutes)
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    owner_user_id UUID REFERENCES auth.users(id),
    owner_email TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizations_owner
    ON public.organizations(owner_user_id);

-- 2. Batches (Cohorts inside an Organization)
CREATE TABLE IF NOT EXISTS public.batches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    target_band NUMERIC DEFAULT 7.0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_batches_org
    ON public.batches(org_id);

-- 3. Organization Members (Owner / Teacher / Student)
CREATE TABLE IF NOT EXISTS public.org_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
    user_id UUID REFERENCES auth.users(id),
    email TEXT NOT NULL,
    display_name TEXT,
    role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('owner', 'teacher', 'student')),
    status TEXT NOT NULL DEFAULT 'active',
    target_band NUMERIC DEFAULT 7.0,
    joined_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (org_id, email)
);

CREATE INDEX IF NOT EXISTS idx_org_members_org_role
    ON public.org_members(org_id, role);
CREATE INDEX IF NOT EXISTS idx_org_members_user
    ON public.org_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_email
    ON public.org_members(lower(email));

-- 4. Invitations (Teacher -> Student / Staff Gmail Invites)
CREATE TABLE IF NOT EXISTS public.invitations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    batch_id UUID REFERENCES public.batches(id) ON DELETE SET NULL,
    invited_email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',
    token TEXT UNIQUE NOT NULL,
    invited_by_user_id UUID,
    invited_by_email TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invitations_org_status
    ON public.invitations(org_id, status);
CREATE INDEX IF NOT EXISTS idx_invitations_email_status
    ON public.invitations(lower(invited_email), status);
CREATE INDEX IF NOT EXISTS idx_invitations_token
    ON public.invitations(token);

-- 5. Additive Teacher Review Columns on Student Activity Tables
ALTER TABLE public.writing_submissions
    ADD COLUMN IF NOT EXISTS teacher_override_band NUMERIC,
    ADD COLUMN IF NOT EXISTS teacher_feedback TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_by_email TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS review_status TEXT DEFAULT 'ai_graded';

ALTER TABLE public.speaking_submissions
    ADD COLUMN IF NOT EXISTS teacher_override_band NUMERIC,
    ADD COLUMN IF NOT EXISTS teacher_feedback TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_by_email TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS review_status TEXT DEFAULT 'ai_graded';

ALTER TABLE public.exam_attempts
    ADD COLUMN IF NOT EXISTS teacher_override_band NUMERIC,
    ADD COLUMN IF NOT EXISTS teacher_feedback TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_by_email TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS review_status TEXT DEFAULT 'ai_graded';

-- 6. Row-Level Security (Strict Non-Destructive Idempotent Policies)
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'organizations' AND policyname = 'Members can view their organizations'
    ) THEN
        CREATE POLICY "Members can view their organizations"
            ON public.organizations FOR SELECT
            TO authenticated
            USING (
                owner_user_id = auth.uid()
                OR EXISTS (
                    SELECT 1 FROM public.org_members m
                    WHERE m.org_id = organizations.id
                      AND m.user_id = auth.uid()
                      AND m.status = 'active'
                )
            );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'batches' AND policyname = 'Members can view org batches'
    ) THEN
        CREATE POLICY "Members can view org batches"
            ON public.batches FOR SELECT
            TO authenticated
            USING (
                EXISTS (
                    SELECT 1 FROM public.org_members m
                    WHERE m.org_id = batches.org_id
                      AND m.user_id = auth.uid()
                      AND m.status = 'active'
                )
            );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'org_members' AND policyname = 'Members can view org roster'
    ) THEN
        CREATE POLICY "Members can view org roster"
            ON public.org_members FOR SELECT
            TO authenticated
            USING (
                user_id = auth.uid()
                OR lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
                OR EXISTS (
                    SELECT 1 FROM public.organizations o
                    WHERE o.id = org_members.org_id
                      AND o.owner_user_id = auth.uid()
                )
            );
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public' AND tablename = 'invitations' AND policyname = 'Invitees and org staff can view invitations'
    ) THEN
        CREATE POLICY "Invitees and org staff can view invitations"
            ON public.invitations FOR SELECT
            TO authenticated
            USING (
                lower(invited_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
                OR EXISTS (
                    SELECT 1 FROM public.org_members m
                    WHERE m.org_id = invitations.org_id
                      AND m.user_id = auth.uid()
                      AND m.role IN ('owner', 'teacher')
                      AND m.status = 'active'
                )
            );
    END IF;
END $$;

-- 7. Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';
