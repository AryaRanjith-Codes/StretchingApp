-- =============================================================================
-- WarmUp Coach — Phase 3 live schema
--
-- Phase 1 modelled coaches / teams / players as separate UUID-keyed tables
-- (001_initial_schema.sql). Phase 2 moved identity into public.profiles with
-- a role enum and a shared text team_code (004_profiles_and_auth.sql). This
-- migration finishes that transition by replacing the Phase 1 tables with a
-- team_code-keyed warm-up data model that fits the coach dashboard:
--
--   teams                  — display metadata for a team_code
--   exercises              — static catalog of warm-up stretches
--   sessions               — one team warm-up event
--   session_exercises      — exercises in a session, in order
--   exercise_completions   — per-player per-exercise form log
--
-- RLS relies on the SECURITY DEFINER helpers from 005_fix_profiles_rls_recursion
-- (current_user_role / current_user_team_code) so policies never recurse.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Retire Phase 1 tables (empty and no longer referenced by the frontend).
-- -----------------------------------------------------------------------------
drop table if exists public.session_attendance cascade;
drop table if exists public.warmup_sessions    cascade;
drop table if exists public.players            cascade;
drop table if exists public.teams              cascade;
drop table if exists public.warmup_programs    cascade;
drop table if exists public.coaches            cascade;

-- Views built on top of the Phase 1 tables need to go too (003_views.sql).
drop view if exists public.v_team_compliance   cascade;
drop view if exists public.v_player_compliance cascade;


-- -----------------------------------------------------------------------------
-- 2. teams — one row per team_code, display metadata.
--    team_code is the stable join key used by profiles.team_code and sessions.
-- -----------------------------------------------------------------------------
create table public.teams (
    team_code       text primary key,
    name            text not null,
    age_group       text,
    season          text,
    coach_id        uuid references public.profiles(id) on delete set null,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
);
alter table public.teams enable row level security;

drop trigger if exists set_updated_at on public.teams;
create trigger set_updated_at
    before update on public.teams
    for each row execute function public.tg_set_updated_at();

create policy "team by shared code"
    on public.teams for select
    using (team_code = public.current_user_team_code());

create policy "team coach write"
    on public.teams for all
    using (
        team_code = public.current_user_team_code()
        and public.current_user_role() = 'coach'
    )
    with check (
        team_code = public.current_user_team_code()
        and public.current_user_role() = 'coach'
    );

grant select, insert, update, delete on public.teams to authenticated;


-- -----------------------------------------------------------------------------
-- 3. exercises — static catalog of warm-up stretches.
-- -----------------------------------------------------------------------------
create table public.exercises (
    id                    uuid primary key default gen_random_uuid(),
    slug                  text unique not null,
    name                  text not null,
    short_name            text not null,
    description           text,
    target_hold_seconds   int,
    target_reps           int,
    muscle_area           text,                 -- knee|hamstring|groin|calf|hip_flexor|quad
    position_order        int not null,
    created_at            timestamptz not null default now()
);
alter table public.exercises enable row level security;

-- Catalog is readable to any signed-in user; only service_role writes to it.
create policy "exercises readable"
    on public.exercises for select
    using (auth.role() = 'authenticated');

grant select on public.exercises to authenticated;


-- -----------------------------------------------------------------------------
-- 4. sessions — one team warm-up event.
-- -----------------------------------------------------------------------------
create table public.sessions (
    id                uuid primary key default gen_random_uuid(),
    team_code         text not null references public.teams(team_code) on delete cascade,
    coach_id          uuid references public.profiles(id) on delete set null,
    title             text,
    scheduled_at      timestamptz not null default now(),
    duration_minutes  int,
    status            text not null default 'scheduled',  -- scheduled|live|completed
    is_pre_match      boolean not null default false,
    notes             text,
    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now()
);
alter table public.sessions enable row level security;

drop trigger if exists set_updated_at on public.sessions;
create trigger set_updated_at
    before update on public.sessions
    for each row execute function public.tg_set_updated_at();

create index idx_sessions_team on public.sessions(team_code, scheduled_at desc);

create policy "session by team"
    on public.sessions for select
    using (team_code = public.current_user_team_code());

create policy "session coach write"
    on public.sessions for all
    using (
        team_code = public.current_user_team_code()
        and public.current_user_role() = 'coach'
    )
    with check (
        team_code = public.current_user_team_code()
        and public.current_user_role() = 'coach'
    );

grant select, insert, update, delete on public.sessions to authenticated;


-- -----------------------------------------------------------------------------
-- 5. session_exercises — which exercises belong to a session.
-- -----------------------------------------------------------------------------
create table public.session_exercises (
    session_id      uuid not null references public.sessions(id) on delete cascade,
    exercise_id     uuid not null references public.exercises(id) on delete restrict,
    position_order  int not null,
    primary key (session_id, exercise_id)
);
alter table public.session_exercises enable row level security;

create policy "session_ex by team"
    on public.session_exercises for select
    using (
        session_id in (
            select id from public.sessions
            where team_code = public.current_user_team_code()
        )
    );

create policy "session_ex coach write"
    on public.session_exercises for all
    using (
        public.current_user_role() = 'coach'
        and session_id in (
            select id from public.sessions
            where team_code = public.current_user_team_code()
        )
    )
    with check (
        public.current_user_role() = 'coach'
        and session_id in (
            select id from public.sessions
            where team_code = public.current_user_team_code()
        )
    );

grant select, insert, update, delete on public.session_exercises to authenticated;


-- -----------------------------------------------------------------------------
-- 6. exercise_completions — per-player per-session per-exercise form log.
--    form_score and deviation_degrees are nullable because a row can represent
--    "scheduled but not performed yet" (completed = false).
-- -----------------------------------------------------------------------------
create table public.exercise_completions (
    id                uuid primary key default gen_random_uuid(),
    session_id        uuid not null references public.sessions(id) on delete cascade,
    player_id         uuid not null references public.profiles(id) on delete cascade,
    exercise_id       uuid not null references public.exercises(id) on delete cascade,
    completed         boolean not null default false,
    form_score        int check (form_score is null or form_score between 0 and 100),
    deviation_degrees numeric,
    notes             text,
    recorded_at       timestamptz,
    created_at        timestamptz not null default now(),
    unique (session_id, player_id, exercise_id)
);
alter table public.exercise_completions enable row level security;

create index idx_completions_session on public.exercise_completions(session_id);
create index idx_completions_player  on public.exercise_completions(player_id);

-- Players see their own rows.
create policy "completion self select"
    on public.exercise_completions for select
    using (player_id = auth.uid());

-- Coaches see every completion on any session in their team.
create policy "completion coach select"
    on public.exercise_completions for select
    using (
        public.current_user_role() = 'coach'
        and session_id in (
            select id from public.sessions
            where team_code = public.current_user_team_code()
        )
    );

-- Players write / update their own rows.
create policy "completion self write"
    on public.exercise_completions for all
    using (player_id = auth.uid())
    with check (player_id = auth.uid());

-- Coaches write on any session in their team.
create policy "completion coach write"
    on public.exercise_completions for all
    using (
        public.current_user_role() = 'coach'
        and session_id in (
            select id from public.sessions
            where team_code = public.current_user_team_code()
        )
    )
    with check (
        public.current_user_role() = 'coach'
        and session_id in (
            select id from public.sessions
            where team_code = public.current_user_team_code()
        )
    );

grant select, insert, update, delete on public.exercise_completions to authenticated;


-- -----------------------------------------------------------------------------
-- 7. Realtime — add the tables the coach dashboard streams.
--    Supabase's `supabase_realtime` publication is what powers the Realtime
--    channel. Adding a table here enables postgres_changes events on it.
-- -----------------------------------------------------------------------------
do $$
begin
    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename  = 'exercise_completions'
    ) then
        execute 'alter publication supabase_realtime add table public.exercise_completions';
    end if;

    if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename  = 'sessions'
    ) then
        execute 'alter publication supabase_realtime add table public.sessions';
    end if;
end
$$;
