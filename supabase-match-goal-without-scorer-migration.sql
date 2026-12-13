-- Our goals can be logged with no scorer: Own Goal, Don't tag, or closing the
-- goal wizard. Those inserts were rejected by match_events_player_required_check,
-- and the paired shot in the same insert was rolled back with them.
-- Safe to re-run.

alter table public.match_events
  drop constraint if exists match_events_player_required_check;

alter table public.match_events
  add constraint match_events_player_required_check
  check (
    event_type in (
      'goal',
      'opponent_goal',
      'formation_change',
      'stat_team_log',
      'pk_attempt',
      'shot_home',
      'shot_away',
      'save_home',
      'save_away',
      'corner_home',
      'corner_away',
      'foul_home',
      'foul_away',
      'offside_home',
      'offside_away',
      'blocked_shot_home',
      'blocked_shot_away'
    )
    or player_id is not null
  );

notify pgrst, 'reload schema';
