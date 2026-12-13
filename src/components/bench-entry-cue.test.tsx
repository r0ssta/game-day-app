import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { LiveTacticalPitch } from '@/components/LiveTacticalPitch'
import { getDefaultFormationId } from '@/lib/formations'
import { createMatchClockStore, MatchClockProvider } from '@/lib/match-clock-store'
import type { MatchPlayer } from '@/types/match'

function matchPlayer(partial: Partial<MatchPlayer> & Pick<MatchPlayer, 'id'>): MatchPlayer {
  return {
    teamId: 'team',
    number: 8,
    firstName: 'Sam',
    lastName: 'Bench',
    position: 'CM',
    primaryPosition: 'CM',
    secondaryPosition: 'CAM',
    ageGroup: 'U13',
    isGuest: false,
    activeStatus: true,
    impact: 'neutral',
    attending: true,
    isFirstHalfStarter: false,
    isSecondHalfStarter: false,
    isOnField: false,
    matchPosition: 'CM',
    totalSecondsPlayed: 0,
    secondsAtPeriodStart: 0,
    subbedInAt: null,
    plusMinus: 0,
    yellowCardCount: 0,
    isSentOff: false,
    ...partial,
  }
}

function renderBench(remainingSeconds: number, bench: MatchPlayer) {
  const store = createMatchClockStore(remainingSeconds)
  const half = 30
  return renderToStaticMarkup(
    <MatchClockProvider store={store}>
      <LiveTacticalPitch
        players={[
          matchPlayer({
            id: 'field',
            firstName: 'Alex',
            lastName: 'Field',
            number: 9,
            isOnField: true,
            isFirstHalfStarter: true,
            subbedInAt: half * 60,
            matchPosition: 'ST',
          }),
          bench,
        ]}
        halfLengthMinutes={half}
        maxFieldPlayers={9}
        periodKey="1"
        formationId={getDefaultFormationId('9v9')}
        teamFormat="9v9"
        onFormationSwitch={() => undefined}
        onSwap={() => undefined}
        onSubIn={() => undefined}
        onSubOut={() => undefined}
        onReassignPosition={() => undefined}
        onMarkOut={() => undefined}
      />
    </MatchClockProvider>,
  )
}

describe('bench entry cue on the live pitch', () => {
  it('colors a bench player amber once they need to come on', () => {
    const html = renderBench(
      12 * 60,
      matchPlayer({ id: 'bench', firstName: 'Sam', secondsAtPeriodStart: 0, totalSecondsPlayed: 0 }),
    )
    expect(html).toContain('Sam')
    expect(html).toContain('bg-amber-300')
    expect(html).toContain('Due')
    expect(html).toContain('Needs to come on to reach half of this period')
  })

  it('leaves the bench alone at kickoff', () => {
    const html = renderBench(
      30 * 60,
      matchPlayer({ id: 'bench', firstName: 'Sam', secondsAtPeriodStart: 0, totalSecondsPlayed: 0 }),
    )
    expect(html).toContain('Sam')
    expect(html).toContain('Sub in')
    expect(html).not.toContain('Who are they replacing?')
    expect(html).not.toContain('bg-amber-300')
    expect(html).not.toContain('Due')
  })
})
