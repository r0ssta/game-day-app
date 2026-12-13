import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { HalftimeLineupAssist } from '@/components/HalftimeLineupAssist'
import { TacticalPitchLineup } from '@/components/TacticalPitchLineup'

const MIN = 60

function pitchPlayer(partial: {
  id: string
  name: string
  number: number
  matchPosition: string
  fieldSeconds: number
  gkSeconds: number
  didNotStartFirstHalf?: boolean
}) {
  return {
    isGuest: false,
    didNotStartFirstHalf: false,
    ...partial,
  }
}

describe('HalftimeLineupAssist', () => {
  it('names who to bring on and who to take off', () => {
    const html = renderToStaticMarkup(
      createElement(HalftimeLineupAssist, {
        bringOn: [
          {
            id: 'gina',
            name: 'Gina',
            minutesLabel: '0m',
            didNotStart: true,
            inGoal: false,
          },
        ],
        comeOff: [
          {
            id: 'evan',
            name: 'Evan',
            minutesLabel: '25m 👟',
            didNotStart: false,
            inGoal: false,
          },
        ],
        unchanged: false,
        keeperStays: true,
        canApply: true,
        onApply: () => undefined,
      }),
    )
    expect(html).toContain('Lowest minutes first')
    expect(html).toContain('The keeper stays in.')
    expect(html).toContain('Gina')
    expect(html).toContain('Didn')
    expect(html).toContain('start')
    expect(html).toContain('Evan')
    expect(html).toContain('Use suggestion')
  })

  it('confirms a lineup that already matches', () => {
    const html = renderToStaticMarkup(
      createElement(HalftimeLineupAssist, {
        bringOn: [],
        comeOff: [],
        unchanged: true,
        keeperStays: false,
        canApply: false,
        onApply: () => undefined,
      }),
    )
    expect(html).toContain('least time on the field')
    expect(html).not.toContain('Use suggestion')
  })
})

describe('TacticalPitchLineup halftime assist', () => {
  const onField = {
    gk: 'ivy',
    'def-l': 'aaron',
    'def-r': 'bella',
    'mid-l': 'chris',
    'mid-r': 'dana',
    fwd: 'evan',
  }

  const players = [
    pitchPlayer({
      id: 'ivy',
      name: 'Ivy',
      number: 1,
      matchPosition: 'GK',
      fieldSeconds: 0,
      gkSeconds: 25 * MIN,
    }),
    pitchPlayer({
      id: 'aaron',
      name: 'Aaron',
      number: 2,
      matchPosition: 'CB',
      fieldSeconds: 25 * MIN,
      gkSeconds: 0,
    }),
    pitchPlayer({
      id: 'bella',
      name: 'Bella',
      number: 3,
      matchPosition: 'CB',
      fieldSeconds: 25 * MIN,
      gkSeconds: 0,
    }),
    pitchPlayer({
      id: 'chris',
      name: 'Chris',
      number: 4,
      matchPosition: 'CM',
      fieldSeconds: 25 * MIN,
      gkSeconds: 0,
    }),
    pitchPlayer({
      id: 'dana',
      name: 'Dana',
      number: 5,
      matchPosition: 'CM',
      fieldSeconds: 25 * MIN,
      gkSeconds: 0,
    }),
    pitchPlayer({
      id: 'evan',
      name: 'Evan',
      number: 6,
      matchPosition: 'ST',
      fieldSeconds: 25 * MIN,
      gkSeconds: 0,
    }),
    pitchPlayer({
      id: 'gina',
      name: 'Gina',
      number: 8,
      matchPosition: 'CM',
      fieldSeconds: 0,
      gkSeconds: 0,
      didNotStartFirstHalf: true,
    }),
    pitchPlayer({
      id: 'hank',
      name: 'Hank',
      number: 9,
      matchPosition: 'ST',
      fieldSeconds: 0,
      gkSeconds: 0,
      didNotStartFirstHalf: true,
    }),
  ]

  const baseProps = {
    title: '2nd Half Lineup',
    players,
    attending: Object.fromEntries(players.map((player) => [player.id, true])),
    starters: Object.fromEntries(
      players.map((player) => [player.id, Object.values(onField).includes(player.id)]),
    ),
    maxFieldPlayers: 6,
    onAssignStarter: () => undefined,
    onRemoveStarter: () => undefined,
    formationId: '2-2-1',
    teamFormat: '6v6' as const,
    initialSlotAssignments: onField,
    constrainLists: false,
  }

  it('offers a clear button and the players who did not start', () => {
    const html = renderToStaticMarkup(
      createElement(TacticalPitchLineup, {
        ...baseProps,
        halftimeAssist: { keepGoalkeeper: true },
      }),
    )
    expect(html).toContain('Clear field')
    expect(html).toContain('Use suggestion')
    expect(html).toContain('Gina')
    expect(html).toContain('Hank')
    expect(html).toContain('>Next<')
    expect(html).toContain('The keeper stays in.')
  })

  it('leaves match setup without the halftime tools', () => {
    const html = renderToStaticMarkup(createElement(TacticalPitchLineup, baseProps))
    expect(html).not.toContain('Clear field')
    expect(html).not.toContain('Use suggestion')
    expect(html).not.toContain('>Next<')
  })
})
