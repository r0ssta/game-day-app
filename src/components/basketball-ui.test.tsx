import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BasketballHome } from '@/components/BasketballHome'
import { BasketballLiveScreen } from '@/components/BasketballLiveScreen'
import { BasketballRecapView } from '@/components/BasketballGameRecap'
import { BasketballMatchSetup } from '@/components/BasketballMatchSetup'
import { BasketballQuarterBreak } from '@/components/BasketballQuarterBreak'
import { BasketballSeasonReport } from '@/components/reporting/BasketballSeasonReport'
import { createMatchClockStore, MatchClockProvider } from '@/lib/match-clock-store'
import { emptySeasonReportData } from '@/lib/season-reporting'
import type { MatchPlayer, RosterPlayer } from '@/types/match'

function rosterPlayer(id: string, firstName: string): RosterPlayer {
  return {
    id,
    teamId: 'team-1',
    number: null,
    firstName,
    lastName: 'Player',
    position: 'CM',
    primaryPosition: 'CM',
    secondaryPosition: 'CM',
    ageGroup: 'U13',
    isGuest: false,
    activeStatus: true,
  }
}

function matchPlayer(
  partial: Partial<MatchPlayer> & Pick<MatchPlayer, 'id' | 'firstName'>,
): MatchPlayer {
  return {
    teamId: 'team-1',
    number: null,
    lastName: 'Player',
    position: 'Guard',
    primaryPosition: 'Guard',
    secondaryPosition: 'Forward',
    ageGroup: 'U13',
    isGuest: false,
    activeStatus: true,
    impact: 'neutral',
    attending: true,
    isFirstHalfStarter: true,
    isSecondHalfStarter: false,
    isOnField: true,
    matchPosition: 'Guard',
    totalSecondsPlayed: 0,
    subbedInAt: 480,
    plusMinus: 0,
    yellowCardCount: 0,
    isSentOff: false,
    ...partial,
  }
}

describe('basketball coach screens', () => {
  it('sets up five starters across four quarters', () => {
    const html = renderToStaticMarkup(
      createElement(BasketballMatchSetup, {
        roster: ['Ava', 'Bea', 'Cleo', 'Dia', 'Eve', 'Fay'].map((name, index) =>
          rosterPlayer(`p${index}`, name),
        ),
        opponent: '',
        onOpponentChange: () => undefined,
        matchDate: '2026-12-12',
        onMatchDateChange: () => undefined,
        matchTime: '10:00',
        onMatchTimeChange: () => undefined,
        locationType: 'home',
        onLocationTypeChange: () => undefined,
        quarterMinutes: 8,
        onQuarterMinutesChange: () => undefined,
        isTest: false,
        onIsTestChange: () => undefined,
        busy: false,
        onStart: async () => undefined,
        onBack: () => undefined,
      }),
    )
    expect(html).toContain('Basketball setup')
    expect(html).toContain('Four quarters')
    expect(html).toContain('Starters 0/5')
    expect(html).toContain('disabled=""')
    expect(html).toContain('8m')
  })

  it('shows point and foul controls on a five-player court', () => {
    const store = createMatchClockStore(480)
    const players = ['Ava', 'Bea', 'Cleo', 'Dia', 'Eve', 'Fay'].map((name, index) =>
      matchPlayer({
        id: `p${index}`,
        firstName: name,
        isOnField: index < 5,
        isSentOff: index === 5,
        matchPosition: index === 4 ? 'Center' : 'Guard',
      }),
    )
    const html = renderToStaticMarkup(
      <MatchClockProvider store={store}>
        <BasketballLiveScreen
          teamName="Capybaras"
          opponent="Rivals"
          homeScore={12}
          awayScore={10}
          currentPeriod={2}
          totalPeriods={4}
          periodClockStarted
          running
          matchId="match-1"
          players={players}
          onLogPlay={async () => undefined}
          onSwap={() => undefined}
          onSubIn={() => undefined}
          onStartPeriod={() => undefined}
          onEndPeriod={() => undefined}
          onEndGame={() => undefined}
          onHome={() => undefined}
        />
      </MatchClockProvider>,
    )
    expect(html).toContain('+2')
    expect(html).toContain('+3')
    expect(html).toContain('FT make')
    expect(html).toContain('FT miss')
    expect(html).toContain('Foul')
    expect(html).toContain('On the court · 5/5')
    expect(html).toContain('End Quarter 2')
    expect(html).toContain('Q2')
    expect(html).not.toContain('Corner')
  })

  it('requires five players before the next quarter', () => {
    const players = ['Ava', 'Bea', 'Cleo', 'Dia', 'Eve'].map((name, index) =>
      matchPlayer({ id: `p${index}`, firstName: name, isOnField: false }),
    )
    const short = renderToStaticMarkup(
      createElement(BasketballQuarterBreak, {
        title: 'Break',
        teamName: 'Capybaras',
        opponent: 'Rivals',
        homeScore: 20,
        awayScore: 18,
        players,
        starters: { p0: true, p1: true },
        onToggleStarter: () => undefined,
        startLabel: 'Start Quarter 2',
        canStart: true,
        onStart: () => undefined,
        onHome: () => undefined,
      }),
    )
    expect(short).toContain('Next five · 2/5')
    expect(short).toContain('disabled=""')

    const ready = renderToStaticMarkup(
      createElement(BasketballQuarterBreak, {
        title: 'Break',
        teamName: 'Capybaras',
        opponent: 'Rivals',
        homeScore: 20,
        awayScore: 18,
        players,
        starters: { p0: true, p1: true, p2: true, p3: true, p4: true },
        onToggleStarter: () => undefined,
        startLabel: 'Start Quarter 2',
        canStart: true,
        onStart: () => undefined,
        onHome: () => undefined,
      }),
    )
    expect(ready).toContain('Next five · 5/5')
    expect(ready).not.toContain('disabled=""')
  })

  it('reports record, points, minutes, and fouls', () => {
    const data = emptySeasonReportData()
    data.seasonRecord = {
      wins: 3,
      losses: 1,
      draws: 1,
      goalsFor: 140,
      goalsAgainst: 110,
      matchesPlayed: 5,
    }
    const html = renderToStaticMarkup(
      createElement(BasketballSeasonReport, {
        teamName: 'Capybaras',
        data,
        roster: [],
        onOpenMatchRecap: () => undefined,
      }),
    )
    expect(html).toContain('3-1-1')
    expect(html).toContain('Points for')
    expect(html).toContain('140')
    expect(html).toContain('Points against')
    expect(html).not.toContain('Clean sheet')
    expect(html).not.toContain('Corner')
  })

  it('creates a named team and adds players by name and number', () => {
    const html = renderToStaticMarkup(
      createElement(BasketballHome, {
        teams: [{ id: 'bball-1', name: 'Capybaras' }],
        activeTeamId: 'bball-1',
        roster: [
          rosterPlayer('p1', 'Ava'),
          { ...rosterPlayer('p2', 'Bea'), number: 12 },
        ],
        rosterLoading: false,
        hasLiveMatch: false,
        onSelectTeam: () => undefined,
        onCreateTeam: async () => undefined,
        onAddPlayer: async () => undefined,
        onRemovePlayer: async () => undefined,
        onStartGame: () => undefined,
        onResumeMatch: () => undefined,
        onOpenMatchRecap: () => undefined,
        onBack: () => undefined,
        onToast: () => undefined,
      }),
    )
    expect(html).toContain('Basketball')
    expect(html).toContain('Create a team')
    expect(html).toContain('Capybaras')
    expect(html).toContain('Add player')
    expect(html).toContain('Start game')
    expect(html).toContain('Ava')
    expect(html).toContain('12')
    expect(html).not.toContain('Age group')
    expect(html).not.toContain('Indoor or outdoor')
    expect(html).not.toContain('Club Admin')
  })

  it('recaps points, fouls, and minutes', () => {
    const html = renderToStaticMarkup(
      createElement(BasketballRecapView, {
        teamName: 'Capybaras',
        opponent: 'Rivals',
        homeScore: 42,
        awayScore: 38,
        rows: [
          { id: 'p1', name: 'Ava Player', number: 4, minutes: '18m', points: 11, fouls: 2 },
        ],
        onHome: () => undefined,
      }),
    )
    expect(html).toContain('42–38')
    expect(html).toContain('Ava Player')
    expect(html).toContain('11 pts')
    expect(html).toContain('2 fouls')
    expect(html).toContain('18m')
    expect(html).not.toContain('Goals')
    expect(html).not.toContain('Parent')
  })
})
