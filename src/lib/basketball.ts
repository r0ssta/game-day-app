import type { DbMatchEvent } from '@/types/database'
import { BASKETBALL_FOUL_OUT } from '@/lib/sport'

export const BASKETBALL_PLAYS = ['points_2', 'points_3', 'ft_make', 'ft_miss', 'foul'] as const

export type BasketballPlay = (typeof BASKETBALL_PLAYS)[number]

export type BasketballSide = 'us' | 'opponent'

export function isBasketballPlay(value: string | null | undefined): value is BasketballPlay {
  return (
    value === 'points_2' ||
    value === 'points_3' ||
    value === 'ft_make' ||
    value === 'ft_miss' ||
    value === 'foul'
  )
}

export function basketballPointValue(play: BasketballPlay): number {
  switch (play) {
    case 'points_2':
      return 2
    case 'points_3':
      return 3
    case 'ft_make':
      return 1
    case 'ft_miss':
    case 'foul':
      return 0
  }
}

export function basketballPlayLabel(play: BasketballPlay): string {
  switch (play) {
    case 'points_2':
      return '+2'
    case 'points_3':
      return '+3'
    case 'ft_make':
      return 'FT make'
    case 'ft_miss':
      return 'FT miss'
    case 'foul':
      return 'Foul'
  }
}

/** Stored on match_events.event_notes so quarter team fouls can be rebuilt. */
export function basketballEventNotes(side: BasketballSide, periodIndex: number): string {
  return `${side}|${Math.max(1, periodIndex)}`
}

export function parseBasketballEventNotes(
  notes: string | null | undefined,
): { side: BasketballSide; periodIndex: number } | null {
  const [side, period] = (notes ?? '').split('|')
  if (side !== 'us' && side !== 'opponent') return null
  const periodIndex = Number(period)
  if (!Number.isInteger(periodIndex) || periodIndex < 1) return null
  return { side, periodIndex }
}

/** Points added to the players on the court. Opponent makes are negative. */
export function basketballPlusMinusDelta(play: BasketballPlay, side: BasketballSide): number {
  const points = basketballPointValue(play)
  if (points === 0) return 0
  return side === 'us' ? points : -points
}

export function isFoulOut(foulCountAfter: number): boolean {
  return foulCountAfter >= BASKETBALL_FOUL_OUT
}

export type BasketballPlayerLine = {
  playerId: string
  points: number
  fouls: number
  assists: number
  ftMade: number
  ftMissed: number
}

export function emptyBasketballLine(playerId: string): BasketballPlayerLine {
  return { playerId, points: 0, fouls: 0, assists: 0, ftMade: 0, ftMissed: 0 }
}

/** Box score from basketball play events. Soccer events are ignored. */
export function aggregateBasketballBox(
  events: Array<Pick<DbMatchEvent, 'event_type' | 'event_notes' | 'player_id' | 'assist_player_id'>>,
): Map<string, BasketballPlayerLine> {
  const lines = new Map<string, BasketballPlayerLine>()
  const ensure = (playerId: string) => {
    const existing = lines.get(playerId)
    if (existing) return existing
    const created = emptyBasketballLine(playerId)
    lines.set(playerId, created)
    return created
  }

  for (const event of events) {
    if (!isBasketballPlay(event.event_type)) continue
    const parsed = parseBasketballEventNotes(event.event_notes)
    const side = parsed?.side ?? 'us'
    if (event.player_id && side === 'us') {
      const row = ensure(event.player_id)
      row.points += basketballPointValue(event.event_type)
      if (event.event_type === 'foul') row.fouls += 1
      if (event.event_type === 'ft_make') row.ftMade += 1
      if (event.event_type === 'ft_miss') row.ftMissed += 1
    }
    if (
      event.assist_player_id &&
      side === 'us' &&
      basketballPointValue(event.event_type) > 0 &&
      event.event_type !== 'ft_make'
    ) {
      ensure(event.assist_player_id).assists += 1
    }
  }

  return lines
}

export function countTeamFouls(
  events: Array<{ event_type: string; event_notes: string | null }>,
  periodIndex: number,
): { us: number; opponent: number } {
  let us = 0
  let opponent = 0
  for (const event of events) {
    if (event.event_type !== 'foul') continue
    const parsed = parseBasketballEventNotes(event.event_notes)
    if (!parsed || parsed.periodIndex !== periodIndex) continue
    if (parsed.side === 'us') us += 1
    else opponent += 1
  }
  return { us, opponent }
}
