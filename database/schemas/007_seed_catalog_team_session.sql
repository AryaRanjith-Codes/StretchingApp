-- =============================================================================
-- Phase 3 seed — exercise catalog + Varsity team + today's session.
--
-- Safe to re-run: every insert uses ON CONFLICT ... DO NOTHING, and the coach
-- assignment UPDATE only touches the single existing coach profile that does
-- not yet have a team_code.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Exercise catalog (matches the 6 stretches rendered by the dashboard).
-- -----------------------------------------------------------------------------
insert into public.exercises
    (slug, name, short_name, description, target_hold_seconds, target_reps, muscle_area, position_order)
values
    ('standing_reach',  'Standing reach',         'Standing',  'Overhead reach with full extension — opens the thoracic spine and lats.',                 20,   null, 'quad',       1),
    ('hamstring_reach', 'Hamstring reach',        'Hamstring', 'Seated single-leg hamstring reach — hinge at the hips, keep a flat back.',                30,   null, 'hamstring',  2),
    ('butterfly',       'Butterfly stretch',      'Butterfly', 'Soles together, knees drop toward the floor — opens the groin and inner thigh.',          30,   null, 'groin',      3),
    ('calf',            'Calf stretch',           'Calf',      'Wall calf stretch, back heel pressed into the floor, knee straight.',                     25,   null, 'calf',       4),
    ('walking_lunge',   'Walking lunge',          'Lunge',     'Long step, back knee near the floor, torso tall. Alternate legs.',                        null, 8,    'hip_flexor', 5),
    ('acl_squat',       'ACL knee control squat', 'ACL',       'Shoulder-width squat tracking knees over toes — control the knee from drifting inward.',  null, 10,   'knee',       6)
on conflict (slug) do nothing;


-- -----------------------------------------------------------------------------
-- 2. Team.
-- -----------------------------------------------------------------------------
insert into public.teams (team_code, name, age_group, season)
values ('VARSITY-2026', 'Varsity Soccer', 'Varsity', '2026 Spring')
on conflict (team_code) do nothing;


-- -----------------------------------------------------------------------------
-- 3. Assign the existing coach profile to the team.
--    Only touches a coach row that still has no team_code — never overwrites
--    a team_code the user has already chosen. If there are multiple unassigned
--    coaches we deliberately pick the oldest one.
-- -----------------------------------------------------------------------------
update public.profiles
   set team_code = 'VARSITY-2026'
 where id = (
        select id from public.profiles
         where role = 'coach'
           and team_code is null
         order by created_at
         limit 1
   );

-- Point the team's coach_id at the same profile for later display.
update public.teams
   set coach_id = (
        select id from public.profiles
         where role = 'coach'
           and team_code = 'VARSITY-2026'
         order by created_at
         limit 1
   )
 where team_code = 'VARSITY-2026'
   and coach_id is null;


-- -----------------------------------------------------------------------------
-- 4. Today's session (pre-match warm-up) + its 6 exercises in order.
--    Only created if the team has no session yet, so re-running this file is a
--    no-op once a session exists.
-- -----------------------------------------------------------------------------
do $$
declare
    new_session_id uuid;
    coach_profile  uuid;
begin
    if exists (select 1 from public.sessions where team_code = 'VARSITY-2026') then
        return;
    end if;

    select id into coach_profile
      from public.profiles
     where team_code = 'VARSITY-2026' and role = 'coach'
     limit 1;

    insert into public.sessions (team_code, coach_id, title, scheduled_at, duration_minutes, status, is_pre_match)
    values ('VARSITY-2026', coach_profile, 'Pre-match warm-up', now(), 20, 'live', true)
    returning id into new_session_id;

    insert into public.session_exercises (session_id, exercise_id, position_order)
    select new_session_id, id, position_order
      from public.exercises
     order by position_order;
end
$$;
