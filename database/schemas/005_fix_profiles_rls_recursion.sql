-- =============================================================================
-- WarmUp Coach — Fix infinite recursion in profiles RLS (Phase 2 hotfix)
-- =============================================================================
--
-- Problem
-- -------
-- The policies "coach reads team roster" and "profile self update" each
-- queried public.profiles from inside their own expression:
--
--   coach reads team roster  (SELECT): EXISTS (SELECT 1 FROM profiles coach ...)
--   profile self update      (WITH CHECK): role = (SELECT p.role FROM profiles p ...)
--
-- Every query against profiles has to evaluate every SELECT policy. The coach
-- policy's EXISTS subquery triggers that evaluation again, Postgres detects
-- the loop and raises SQLSTATE 42P17 ("infinite recursion detected in policy
-- for relation "profiles""). PostgREST surfaces that as HTTP 500.
--
-- Fix
-- ---
-- Move the profiles lookup into SECURITY DEFINER helpers. The helpers run as
-- their owner (postgres, which has BYPASSRLS), so their inner SELECT is NOT
-- subject to the profiles policies — the recursion chain is broken.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Helpers
-- -----------------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql
security definer
stable
set search_path = public
as $$
    select role from public.profiles where id = auth.uid()
$$;

create or replace function public.current_user_team_code()
returns text
language sql
security definer
stable
set search_path = public
as $$
    select team_code from public.profiles where id = auth.uid()
$$;

revoke all on function public.current_user_role()      from public;
revoke all on function public.current_user_team_code() from public;
grant execute on function public.current_user_role()      to authenticated;
grant execute on function public.current_user_team_code() to authenticated;


-- -----------------------------------------------------------------------------
-- 2. Replace the two recursive policies
-- -----------------------------------------------------------------------------
drop policy if exists "coach reads team roster" on public.profiles;
drop policy if exists "profile self update"     on public.profiles;

-- a) Coaches can read Student/Player rows that share their team_code.
--    No subquery on profiles — the helper does the lookup once, out of band.
create policy "coach reads team roster"
    on public.profiles for select
    using (
        role = 'student_player'
        and team_code is not null
        and public.current_user_role() = 'coach'
        and team_code = public.current_user_team_code()
    );

-- b) A user can update their own row but cannot change their role.
--    Role comparison goes through the helper instead of a correlated subquery.
create policy "profile self update"
    on public.profiles for update
    using (id = auth.uid())
    with check (
        id = auth.uid()
        and role = public.current_user_role()
    );
