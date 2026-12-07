import { createElement, useRef, type MutableRefObject } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ClubAdminScreen } from '@/components/ClubAdminScreen'
import { HalfLengthStepper } from '@/components/HalfLengthStepper'
import { MatchHeader } from '@/components/MatchHeader'
import { createMatchClockStore, MatchClockProvider } from '@/lib/match-clock-store'
import { MatchSetupPage } from '@/pages/MatchSetupPage'
import type { DbSeason } from '@/types/database'

const season = (venue: 'indoor' | 'outdoor', id: string, name: string): DbSeason => ({
  id,
  club_id: 'club-1',
  name,
  status: 'active',
  starts_on: '2026-09-01',
  ends_on: '2026-11-01',
  venue,
  created_at: '2026-01-01T00:00:00.000Z',
})

const noop = () => undefined
const noopAsync = async () => undefined

function renderClubAdmin(active: DbSeason) {
  return renderToStaticMarkup(
    createElement(ClubAdminScreen, {
      teams: [{ id: 'team-1', name: 'Capybaras', ageGroup: 'U13', activeStatus: true }],
      reportTeams: [],
      seasons: [active],
      activeSeasonId: active.id,
      activeSeason: active,
      currentUserId: null,
      onCreateTeam: async () => undefined,
      onUpdateTeam: noopAsync,
      onArchiveTeam: async () => undefined,
      onRestoreTeam: async () => undefined,
      onCreateSeason: noopAsync,
      onUpdateSeason: noopAsync,
      onActivateSeason: noopAsync,
      onArchiveSeason: noopAsync,
      onSeasonHasMatches: async () => false,
      onCreatePoolPlayer: noopAsync,
      onAssignPoolPlayer: noopAsync,
      loadAgeGroupPool: async () => [],
      onSetPlayerActive: noopAsync,
      clubId: 'club-1',
      clubName: 'Velocity',
      onBackToHome: noop,
      onToast: noop,
    }),
  )
}

describe('indoor season UI', () => {
  it('shows an outdoor season badge and outdoor age groups', () => {
    const html = renderClubAdmin(season('outdoor', 's-out', 'Fall Outdoor'))
    expect(html).toContain('Outdoor')
    expect(html).toContain('U13 (11v11)')
    expect(html).toContain('U9 (7v7)')
    expect(html).not.toContain('High School (6v6)')
    expect(html).not.toContain('U9/U10 (7v7)')
  })

  it('defaults a new team to the indoor season and lists 7v7 and 6v6 bands', () => {
    const html = renderClubAdmin(season('indoor', 's-in', 'Winter Indoor'))
    expect(html).toContain('Indoor')
    expect(html).toContain('U9/U10 (7v7)')
    expect(html).toContain('U11/U12 (7v7)')
    expect(html).toContain('U13/U14 (6v6)')
    expect(html).toContain('High School (6v6)')
    expect(html).not.toContain('U16 (11v11)')
  })

  it('steps indoor half length by one minute and hides the outdoor preset list', () => {
    const stepper = renderToStaticMarkup(
      createElement(HalfLengthStepper, {
        id: 'period-length',
        value: 20,
        step: 1,
        onChange: noop,
      }),
    )
    expect(stepper).toContain('value="20"')
    expect(stepper).toContain('Decrease by 1 minute')
    expect(stepper).toContain('Increase by 1 minute')
  })

  it('shows six players on the field and a 20-minute stepper for a 6v6 indoor setup', () => {
    function Setup() {
      const assignmentsRef = useRef<Record<string, string | null> | null>(null)
      return createElement(MatchSetupPage, {
        activeTeamId: 'team-1',
        activeTeamName: 'U13/U14 Indoor',
        activeTeamFormat: '6v6',
        teamSwitcher: null,
        coachName: 'Coach',
        onCoachNameChange: noop,
        teamHeadCoaches: [],
        teamAssistants: [],
        allCoachNames: [],
        rosterLoading: false,
        suggestedJersey: 1,
        onAddPlayer: async () => undefined,
        opponent: 'Rival',
        onOpponentChange: noop,
        matchDate: '2026-12-07',
        onMatchDateChange: noop,
        matchTime: '18:00',
        onMatchTimeChange: noop,
        locationType: 'home',
        onLocationTypeChange: noop,
        tournamentGame: false,
        onTournamentGameChange: noop,
        isTestMatch: false,
        onIsTestMatchChange: noop,
        goesToPks: false,
        onGoesToPksChange: noop,
        isTournamentKnockout: false,
        onIsTournamentKnockoutChange: noop,
        totalPeriods: 2,
        onTotalPeriodsChange: noop,
        allowThreePeriods: false,
        halfLengthMinutes: 20,
        halfLengthStep: 1,
        onHalfLengthChange: noop,
        gkPlaysFullHalf: false,
        onGkPlaysFullHalfChange: noop,
        subFrequency: 'medium',
        onSubFrequencyChange: noop,
        onSetupSubIntervalMinutesChange: noop,
        masterRoster: [],
        setupLineup: { attending: {}, startFirstHalf: {} },
        firstHalfFormation: '2-2-1',
        onSetFirstHalfFormation: noop,
        onSetAttending: noop,
        onSetStartFirstHalf: noop,
        onSetMatchPosition: noop,
        onEditPlayer: noop,
        onScheduleMatch: noop,
        onStartLiveNow: noop,
        canStartMatch: true,
        startMatchBlockReason: null,
        attendingCount: 0,
        lineupPresets: [],
        onLoadLineupPreset: noop,
        onBackToHome: noop,
        setupPitchKey: 1,
        setupAssignmentsRef: assignmentsRef as MutableRefObject<Record<string, string | null> | null>,
        guestAgeGroup: 'U13/U14',
        onAddGuestFromPool: async () => undefined,
        loadAgeGroupPool: async () => [],
      })
    }
    const html = renderToStaticMarkup(createElement(Setup))
    expect(html).toContain('6v6 format · 6 on field')
    expect(html).toContain('value="20"')
    expect(html).toContain('Decrease by 1 minute')
    expect(html).not.toContain('U9/U10 league games typically use 3 periods')
    expect(html).not.toContain('<select id="period-length"')
  })

  it('hides corner buttons on an indoor match header and keeps them outdoors', () => {
    const store = createMatchClockStore(0)
    const header = (showCorners: boolean) =>
      renderToStaticMarkup(
        <MatchClockProvider store={store}>
          <MatchHeader
            teamName="Indoor"
            coachName="Coach"
            opponent="Rival"
            homeScore={0}
            awayScore={0}
            period="1st"
            currentPeriod={1}
            totalPeriods={2}
            halfLengthMinutes={20}
            running={false}
            periodClockStarted
            onHome={noop}
            onLogGoal={noop}
            onOpponentGoal={noop}
            onLogShot={noop}
            onLogSave={noop}
            onLogCorner={noop}
            showCorners={showCorners}
          />
        </MatchClockProvider>,
      )
    const indoor = header(false)
    const outdoor = header(true)
    expect(indoor).not.toContain('+ Corner')
    expect(indoor).not.toContain('Corners')
    expect(indoor).toContain('+ Shot')
    expect(outdoor).toContain('+ Corner')
    expect(outdoor).toContain('Corners')
  })
})
