-- Basketball as a second sport on the same match spine.
-- Safe to re-run.

alter table public.teams
  add column if not exists sport text not null default 'soccer';

alter table public.teams
  drop constraint if exists teams_sport_check;

alter table public.teams
  add constraint teams_sport_check
  check (sport in ('soccer', 'basketball'));

comment on column public.teams.sport is
  'soccer (default) or basketball. Existing teams stay soccer.';

alter table public.teams
  drop constraint if exists teams_format_check;

alter table public.teams
  add constraint teams_format_check
  check (format in ('5v5', '6v6', '7v7', '9v9', '11v11'));

alter table public.team_formations
  drop constraint if exists team_formations_format_check;

alter table public.team_formations
  add constraint team_formations_format_check
  check (format in ('5v5', '6v6', '7v7', '9v9', '11v11'));

alter table public.matches
  drop constraint if exists matches_total_periods_check;

alter table public.matches
  add constraint matches_total_periods_check
  check (total_periods in (2, 3, 4));

alter table public.matches
  drop constraint if exists matches_current_period_check;

alter table public.matches
  add constraint matches_current_period_check
  check (current_period >= 1 and current_period <= 5);

alter table public.matches
  drop constraint if exists matches_period_check;

alter table public.matches
  add constraint matches_period_check
  check (period in ('1st', '2nd', '3rd', '4th', 'OT'));

comment on column public.matches.total_periods is
  '2 = halves, 3 = periods, 4 = basketball quarters. Overtime uses current_period 5 and period OT without raising total_periods.';

alter table public.match_events
  drop constraint if exists match_events_event_type_check;

alter table public.match_events
  add constraint match_events_event_type_check
  check (event_type in (
    'goal',
    'assist',
    'sub_in',
    'sub_out',
    'position_change',
    'opponent_goal',
    'formation_change',
    'stat_shot_on_target',
    'stat_shot_off_target',
    'stat_goal',
    'stat_assist',
    'stat_dribble',
    'stat_tackle',
    'stat_save',
    'stat_pass',
    'stat_key_pass',
    'stat_team_log',
    'pk_attempt',
    'yellow_card',
    'red_card',
    'shot_home',
    'shot_away',
    'save_home',
    'save_away',
    'corner_home',
    'corner_away',
    'points_2',
    'points_3',
    'ft_make',
    'ft_miss',
    'foul'
  ));

alter table public.match_events
  drop constraint if exists match_events_player_required_check;

alter table public.match_events
  add constraint match_events_player_required_check
  check (
    event_type in (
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
      'points_2',
      'points_3',
      'ft_make',
      'ft_miss',
      'foul'
    )
    or player_id is not null
  );

-- Parent Hub live select: keep the existing feed and add basketball plays.
drop policy if exists "match_events_select_parent_live" on public.match_events;
create policy "match_events_select_parent_live"
  on public.match_events for select to anon, authenticated
  using (
    exists (
      select 1
      from public.matches m
      join public.teams t on t.id = m.team_id
      where m.id = match_events.match_id
        and m.status in (
          'live',
          'extra_time_first_half',
          'extra_time_second_half',
          'penalty_shootout'
        )
        and coalesce(m.is_test, false) = false
        and t.active_status is distinct from false
        and match_events.event_type in (
          'goal',
          'opponent_goal',
          'yellow_card',
          'red_card',
          'sub_in',
          'sub_out',
          'position_change',
          'shot_home',
          'shot_away',
          'save_home',
          'save_away',
          'corner_home',
          'corner_away',
          'pk_attempt',
          'points_2',
          'points_3',
          'ft_make',
          'ft_miss',
          'foul'
        )
    )
  );
