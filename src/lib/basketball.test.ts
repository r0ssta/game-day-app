import { describe, expect, it } from 'vitest'
import {
  aggregateBasketballBox,
  basketballEventNotes,
  basketballPlusMinusDelta,
  basketballPointValue,
  countTeamFouls,
  isFoulOut,
  parseBasketballEventNotes,
} from '@/lib/basketball'
import { formatPeriodLong, formatPeriodShort, coerceTotalPeriods } from '@/lib/match-periods'
import { isBasketballTeam, normalizeTeamSport } from '@/lib/sport'
import { getMaxFieldPlayersForFormat, normalizeTeamFormat } from '@/lib/team-format'

describe('basketball sport', () => {
  it('treats missing sport as soccer and 5v5 as basketball', () => {
    expect(normalizeTeamSport(null)).toBe('soccer')
    expect(normalizeTeamSport(undefined, '5v5')).toBe('basketball')
    expect(isBasketballTeam({ sport: 'basketball', format: '9v9' })).toBe(true)
    expect(normalizeTeamFormat('5v5')).toBe('5v5')
    expect(getMaxFieldPlayersForFormat('5v5')).toBe(5)
  })

  it('keeps four quarters and labels overtime', () => {
    expect(coerceTotalPeriods(4)).toBe(4)
    expect(coerceTotalPeriods(9)).toBe(2)
    expect(formatPeriodShort(3, 4)).toBe('Q3')
    expect(formatPeriodShort(5, 4)).toBe('OT')
    expect(formatPeriodLong(4, 4)).toBe('Quarter 4')
    expect(formatPeriodLong(5, 4)).toBe('Overtime')
  })
})

describe('basketball scoring', () => {
  it('scores 2, 3, and 1 and fouls a player out at 5', () => {
    expect(basketballPointValue('points_2')).toBe(2)
    expect(basketballPointValue('points_3')).toBe(3)
    expect(basketballPointValue('ft_make')).toBe(1)
    expect(basketballPlusMinusDelta('points_3', 'us')).toBe(3)
    expect(basketballPlusMinusDelta('points_2', 'opponent')).toBe(-2)
    expect(basketballPlusMinusDelta('foul', 'us')).toBe(0)
    expect(isFoulOut(4)).toBe(false)
    expect(isFoulOut(5)).toBe(true)
  })

  it('aggregates points, fouls, and quarter team fouls', () => {
    const notes = basketballEventNotes('us', 2)
    expect(parseBasketballEventNotes(notes)).toEqual({ side: 'us', periodIndex: 2 })
    const events = [
      {
        event_type: 'points_2' as const,
        event_notes: basketballEventNotes('us', 1),
        player_id: 'p1',
        assist_player_id: 'p2',
      },
      {
        event_type: 'ft_make' as const,
        event_notes: basketballEventNotes('us', 1),
        player_id: 'p1',
        assist_player_id: null,
      },
      {
        event_type: 'foul' as const,
        event_notes: basketballEventNotes('us', 1),
        player_id: 'p1',
        assist_player_id: null,
      },
      {
        event_type: 'foul' as const,
        event_notes: basketballEventNotes('opponent', 1),
        player_id: null,
        assist_player_id: null,
      },
      {
        event_type: 'points_3' as const,
        event_notes: basketballEventNotes('opponent', 2),
        player_id: null,
        assist_player_id: null,
      },
    ]
    const box = aggregateBasketballBox(events)
    expect(box.get('p1')).toMatchObject({ points: 3, fouls: 1, ftMade: 1 })
    expect(box.get('p2')?.assists).toBe(1)
    expect(countTeamFouls(events, 1)).toEqual({ us: 1, opponent: 1 })
    expect(countTeamFouls(events, 2)).toEqual({ us: 0, opponent: 0 })
  })
})
