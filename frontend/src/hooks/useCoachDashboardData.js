import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabaseClient.js';

/**
 * useCoachDashboardData
 * ---------------------
 * Single data hook powering the coach dashboard. It owns:
 *
 *   1. One-shot loads of static-ish data (team metadata, exercise catalog).
 *   2. A rolling load of the "current" session for the coach's team —
 *      defined as the most recent sessions row whose team_code matches.
 *   3. The full set of exercise_completions for that session, joined to the
 *      profile rows that make up the roster.
 *   4. A realtime channel that re-fetches whenever completions or the
 *      session row change (coach sees players finish stretches as it happens).
 *
 * Derived series the dashboard consumes — `squad`, `formAccuracySeries`,
 * `completionSeries`, `alerts` — are computed via useMemo from the raw state,
 * so a single refetch updates every widget consistently.
 *
 * A coach whose profile has no team_code lands in a well-defined empty state:
 * everything returns [] or null and the hook sets needsTeamCode = true so the
 * dashboard can nudge them to set one.
 */
export function useCoachDashboardData({ profile }) {
  const teamCode = profile?.team_code ?? null;

  const [team, setTeam] = useState(null);
  const [session, setSession] = useState(null);
  const [exercises, setExercises] = useState([]);
  const [roster, setRoster] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Guard against setState-after-unmount during slow queries.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadAll = useCallback(async () => {
    if (!teamCode) {
      setLoading(false);
      return;
    }

    setError(null);

    try {
      // Catalog + team + latest session in parallel — they're independent.
      const [exRes, teamRes, sessionRes] = await Promise.all([
        supabase.from('exercises').select('*').order('position_order'),
        supabase.from('teams').select('*').eq('team_code', teamCode).maybeSingle(),
        supabase
          .from('sessions')
          .select('*')
          .eq('team_code', teamCode)
          .order('scheduled_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (exRes.error) throw exRes.error;
      if (teamRes.error) throw teamRes.error;
      if (sessionRes.error) throw sessionRes.error;

      const rosterRes = await supabase
        .from('profiles')
        .select('id, full_name, email, team_code, grade_level')
        .eq('team_code', teamCode)
        .eq('role', 'student_player')
        .order('full_name');
      if (rosterRes.error) throw rosterRes.error;

      let completionsData = [];
      if (sessionRes.data?.id) {
        const compRes = await supabase
          .from('exercise_completions')
          .select('*')
          .eq('session_id', sessionRes.data.id);
        if (compRes.error) throw compRes.error;
        completionsData = compRes.data || [];
      }

      if (!mountedRef.current) return;
      setExercises(exRes.data || []);
      setTeam(teamRes.data);
      setSession(sessionRes.data);
      setRoster(rosterRes.data || []);
      setCompletions(completionsData);
    } catch (e) {
      console.error('[useCoachDashboardData] load failed', e);
      if (mountedRef.current) setError(e);
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [teamCode]);

  useEffect(() => {
    setLoading(true);
    loadAll();
  }, [loadAll]);

  // Realtime: watch completions for the current session and sessions for the
  // team. Any change refetches — small cost, keeps the derivation code simple
  // and immune to out-of-order events.
  useEffect(() => {
    if (!session?.id || !teamCode) return undefined;

    const channel = supabase
      .channel(`coach-dash:${session.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'exercise_completions',
          filter: `session_id=eq.${session.id}`,
        },
        () => loadAll(),
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'sessions',
          filter: `team_code=eq.${teamCode}`,
        },
        () => loadAll(),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.id, teamCode, loadAll]);

  // ------------------------------------------------------------------
  // Derivations — all computed from the raw state so a single refetch
  // keeps every widget consistent.
  // ------------------------------------------------------------------

  const completionsByPlayer = useMemo(() => {
    const map = new Map();
    for (const c of completions) {
      if (!map.has(c.player_id)) map.set(c.player_id, []);
      map.get(c.player_id).push(c);
    }
    return map;
  }, [completions]);

  const completionsByExercise = useMemo(() => {
    const map = new Map();
    for (const c of completions) {
      if (!map.has(c.exercise_id)) map.set(c.exercise_id, []);
      map.get(c.exercise_id).push(c);
    }
    return map;
  }, [completions]);

  const squad = useMemo(() => {
    const total = exercises.length;
    return roster.map((player) => {
      const rows = completionsByPlayer.get(player.id) || [];
      const completed = rows.filter((r) => r.completed).length;
      const scored = rows.filter((r) => r.form_score != null);
      const avgForm = scored.length
        ? Math.round(scored.reduce((s, r) => s + r.form_score, 0) / scored.length)
        : null;
      const pct = avgForm ?? Math.round((completed / Math.max(total, 1)) * 100);
      const tier = pct >= 80 ? 'strong' : pct >= 65 ? 'watch' : 'low';

      const parts = (player.full_name || player.email || 'Player').split(/\s+/);
      const initials = (parts[0]?.[0] || '') + (parts[1]?.[0] || '');

      return {
        id: player.id,
        name: player.full_name || player.email || 'Player',
        role: player.grade_level || 'Player',
        initials: initials.toUpperCase(),
        number: null,
        completed,
        total,
        pct,
        tier,
      };
    });
  }, [roster, exercises, completionsByPlayer]);

  const formAccuracySeries = useMemo(() => {
    return exercises.map((ex) => {
      const rows = (completionsByExercise.get(ex.id) || []).filter((r) => r.form_score != null);
      const value = rows.length
        ? Math.round(rows.reduce((s, r) => s + r.form_score, 0) / rows.length)
        : 0;
      return { label: ex.short_name, value };
    });
  }, [exercises, completionsByExercise]);

  const completionSeries = useMemo(() => {
    const rosterSize = Math.max(roster.length, 1);
    return exercises.map((ex) => {
      const rows = completionsByExercise.get(ex.id) || [];
      const completed = rows.filter((r) => r.completed).length;
      const value = Math.round((completed / rosterSize) * 100);
      const tier = value >= 85 ? 'strong' : value >= 65 ? 'watch' : 'low';
      return { label: ex.short_name, value, tier };
    });
  }, [exercises, completionsByExercise, roster.length]);

  const alerts = useMemo(() => {
    const flagged = completions
      .filter((c) => c.notes && c.notes.trim().length > 0)
      .map((c) => {
        const ex = exercises.find((e) => e.id === c.exercise_id);
        const player = roster.find((p) => p.id === c.player_id);
        const severity = (c.form_score ?? 0) < 60 ? 'HIGH' : 'MED';
        return {
          id: c.id,
          name: player?.full_name || 'Player',
          severity,
          deviation: c.deviation_degrees != null ? `${Math.round(c.deviation_degrees)}° off` : '',
          title: `${ex?.name || 'Exercise'}`,
          detail: c.notes,
          formScore: c.form_score,
        };
      })
      .sort((a, b) => (b.severity === 'HIGH' ? 1 : 0) - (a.severity === 'HIGH' ? 1 : 0));
    return flagged;
  }, [completions, exercises, roster]);

  const summary = useMemo(() => {
    const rosterSize = roster.length;
    const completedPlayers = squad.filter((s) => s.completed === s.total && s.total > 0).length;
    const avgForm = squad.length
      ? Math.round(squad.reduce((s, r) => s + r.pct, 0) / squad.length)
      : 0;
    return {
      rosterSize,
      completedPlayers,
      avgForm,
      alertCount: alerts.length,
    };
  }, [roster.length, squad, alerts.length]);

  return {
    loading,
    error,
    needsTeamCode: !teamCode,
    team,
    session,
    exercises,
    roster,
    completions,
    squad,
    formAccuracySeries,
    completionSeries,
    alerts,
    summary,
    refetch: loadAll,
  };
}
