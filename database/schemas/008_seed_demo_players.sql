-- =============================================================================
-- Phase 3 seed — 8 demo student_player accounts + their completions for the
-- Varsity Soccer pre-match session.
--
-- Mechanics
-- ---------
-- Inserting into auth.users fires the public.handle_new_user() trigger from
-- 004_profiles_and_auth.sql, which reads raw_user_meta_data to auto-create
-- matching public.profiles rows with role='student_player' and
-- team_code='VARSITY-2026'. That means we never touch public.profiles
-- directly here — the trigger owns that, exactly as a real signup would.
--
-- Idempotency
-- -----------
-- Each insert is ON CONFLICT (id) DO NOTHING keyed on a deterministic UUID
-- from the player's slug, so this file is safe to re-run. The completions
-- block is UPSERTed on the (session_id, player_id, exercise_id) unique index.
--
-- Deleting the demo
-- -----------------
--   delete from auth.users where email like '%@demo.warmup.local';
-- The cascade on public.profiles.id → auth.users(id) removes the profiles,
-- and the cascades on exercise_completions/sessions clean up from there.
-- =============================================================================

-- Fixed, deterministic UUIDs so re-runs line up with the ON CONFLICT clause
-- and the completions block below can reference them by subquery on email.
with players (uid, email, full_name, jersey_number, position_label, completed_count, form_offset) as (
    values
        -- uid                                         email                                full_name          #   position      done  form±
        ('11111111-1111-4111-8111-111111111101'::uuid, 'marcus.reyes@demo.warmup.local',     'Marcus Reyes',   10, 'Forward',     6,  12),
        ('11111111-1111-4111-8111-111111111102'::uuid, 'noah.kim@demo.warmup.local',         'Noah Kim',       22, 'Goalkeeper',  6,   8),
        ('11111111-1111-4111-8111-111111111103'::uuid, 'diego.santos@demo.warmup.local',     'Diego Santos',    7, 'Midfielder',  6,   6),
        ('11111111-1111-4111-8111-111111111104'::uuid, 'liam.walsh@demo.warmup.local',       'Liam Walsh',      5, 'Defender',    6,   0),
        ('11111111-1111-4111-8111-111111111105'::uuid, 'andre.silva@demo.warmup.local',      'Andre Silva',    14, 'Midfielder',  5,  -9),
        ('11111111-1111-4111-8111-111111111106'::uuid, 'aiden.walker@demo.warmup.local',     'Aiden Walker',    4, 'Defender',    5, -21),
        ('11111111-1111-4111-8111-111111111107'::uuid, 'tyler.brooks@demo.warmup.local',     'Tyler Brooks',    9, 'Forward',     4, -24),
        ('11111111-1111-4111-8111-111111111108'::uuid, 'jordan.lee@demo.warmup.local',       'Jordan Lee',     11, 'Winger',      4, -27)
)
insert into auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change
)
select
    p.uid,
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    p.email,
    -- Unguessable random hash so these seed accounts can never be logged into.
    -- The coach dashboard reads their profile and completions rows; no one ever
    -- signs in as them, so a known password isn't needed and would be a liability.
    crypt(gen_random_uuid()::text, gen_salt('bf')),
    now(),
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object(
        'full_name',   p.full_name,
        'role',        'student_player',
        'team_code',   'VARSITY-2026',
        'grade_level', p.position_label,
        'jersey',      p.jersey_number
    ),
    now(),
    now(),
    '', '', '', ''
from players p
on conflict (id) do nothing;


-- Completions — six rows per player (the whole session's exercises).
-- form_score = base_per_exercise + player.form_offset, clamped to [0, 100].
-- completed=true for the first N exercises (N = completed_count from above).
with players as (
    select
        u.id                                       as player_id,
        (u.raw_user_meta_data->>'full_name')       as full_name,
        case u.email
            when 'marcus.reyes@demo.warmup.local' then 6
            when 'noah.kim@demo.warmup.local'     then 6
            when 'diego.santos@demo.warmup.local' then 6
            when 'liam.walsh@demo.warmup.local'   then 6
            when 'andre.silva@demo.warmup.local'  then 5
            when 'aiden.walker@demo.warmup.local' then 5
            when 'tyler.brooks@demo.warmup.local' then 4
            when 'jordan.lee@demo.warmup.local'   then 4
        end                                        as completed_count,
        case u.email
            when 'marcus.reyes@demo.warmup.local' then  12
            when 'noah.kim@demo.warmup.local'     then   8
            when 'diego.santos@demo.warmup.local' then   6
            when 'liam.walsh@demo.warmup.local'   then   0
            when 'andre.silva@demo.warmup.local'  then  -9
            when 'aiden.walker@demo.warmup.local' then -21
            when 'tyler.brooks@demo.warmup.local' then -24
            when 'jordan.lee@demo.warmup.local'   then -27
        end                                        as form_offset
      from auth.users u
     where u.email like '%@demo.warmup.local'
),
session_row as (
    select id as session_id
      from public.sessions
     where team_code = 'VARSITY-2026'
     order by scheduled_at desc
     limit 1
),
ex_base as (
    -- Base form % per exercise, mirroring FORM_ACCURACY_SERIES in the UI.
    select e.id as exercise_id, e.position_order, e.slug,
           case e.slug
             when 'standing_reach'  then 82
             when 'hamstring_reach' then 78
             when 'butterfly'       then 74
             when 'calf'            then 77
             when 'walking_lunge'   then 71
             when 'acl_squat'       then 68
           end as base_form
      from public.exercises e
)
insert into public.exercise_completions
    (session_id, player_id, exercise_id, completed, form_score, deviation_degrees, notes, recorded_at)
select
    sr.session_id,
    pl.player_id,
    eb.exercise_id,
    (eb.position_order <= pl.completed_count),
    greatest(0, least(100, eb.base_form + pl.form_offset)),
    case
        when eb.slug = 'acl_squat'     and pl.form_offset <= -24 then 18
        when eb.slug = 'hamstring_reach' and pl.form_offset <= -27 then 22
        when eb.slug = 'walking_lunge' and pl.form_offset <= -21 then 12
        else null
    end,
    case
        when eb.slug = 'acl_squat'     and pl.form_offset <= -24 then
            'Right knee tracks 18° medial of the ankle — classic ACL-risk pattern. Reference keeps the knee stacked over the toes.'
        when eb.slug = 'hamstring_reach' and pl.form_offset <= -27 then
            'Spine flexes instead of hinging at the hips — hamstring never loads. Cue a flat back and hinge from the hips.'
        when eb.slug = 'walking_lunge' and pl.form_offset <= -21 then
            'Front knee stops at 120°, target is 90°. Deeper step, vertical shin.'
        else null
    end,
    case when eb.position_order <= pl.completed_count then now() else null end
from players pl
cross join ex_base eb
cross join session_row sr
on conflict (session_id, player_id, exercise_id) do nothing;
