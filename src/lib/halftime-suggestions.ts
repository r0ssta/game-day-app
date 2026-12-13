import { isGoalkeeperPosition } from '@/lib/match-shot-save'
import {
  buildAssignmentsFromStarters,
  type FormationSlot,
} from '@/lib/formations'

/**
 * Next-period XI at the break.
 * Lowest whole minutes play next. Equal minutes go to players who did not start.
 * One goalkeeper is kept in the XI whenever anyone can keep.
 */
export type HalftimeSuggestionPlayer = {
  id: string
  name: string
  attending: boolean
  sentOff: boolean
  /** Did not start the opening period. */
  didNotStart: boolean
  /** Field plus goalkeeper seconds already played, including the open stint. */
  playedSeconds: number
  /** Match position is in goal right now. */
  inGoal: boolean
  /** Can cover goal: in goal now, or a roster goalkeeper. */
  canKeep: boolean
}

export type HalftimeSuggestion = {
  /**
   * Next XI. The goalkeeper is first when one was chosen, then the rest in
   * fairness order, so slot filling locks the gloves before other exact matches.
   */
  playerIds: string[]
  goalkeeperId: string | null
  /** The goalkeeper already on the field keeps the gloves. */
  goalkeeperStays: boolean
  bringOn: HalftimeSuggestionPlayer[]
  comeOff: HalftimeSuggestionPlayer[]
  unchanged: boolean
}

export type HalftimeSuggestionInput = {
  players: HalftimeSuggestionPlayer[]
  onFieldIds: Iterable<string>
  maxFieldPlayers: number
  /** When true, a goalkeeper already on the field keeps the gloves. */
  keepGoalkeeper: boolean
}

function wholeMinutes(playedSeconds: number): number {
  if (!Number.isFinite(playedSeconds) || playedSeconds <= 0) return 0
  return Math.floor(playedSeconds / 60)
}

/** Lowest minutes, then players who did not start, then name. */
export function compareHalftimeFairness(
  a: Pick<HalftimeSuggestionPlayer, 'id' | 'name' | 'didNotStart' | 'playedSeconds'>,
  b: Pick<HalftimeSuggestionPlayer, 'id' | 'name' | 'didNotStart' | 'playedSeconds'>,
): number {
  const minuteDelta = wholeMinutes(a.playedSeconds) - wholeMinutes(b.playedSeconds)
  if (minuteDelta !== 0) return minuteDelta
  if (a.didNotStart !== b.didNotStart) return a.didNotStart ? -1 : 1
  const nameDelta = a.name.localeCompare(b.name)
  if (nameDelta !== 0) return nameDelta
  return a.id.localeCompare(b.id)
}

function byMostMinutes(
  a: HalftimeSuggestionPlayer,
  b: HalftimeSuggestionPlayer,
): number {
  const minuteDelta = wholeMinutes(b.playedSeconds) - wholeMinutes(a.playedSeconds)
  if (minuteDelta !== 0) return minuteDelta
  const nameDelta = a.name.localeCompare(b.name)
  if (nameDelta !== 0) return nameDelta
  return a.id.localeCompare(b.id)
}

function uniquePlayers(players: HalftimeSuggestionPlayer[]): HalftimeSuggestionPlayer[] {
  const seen = new Set<string>()
  const unique: HalftimeSuggestionPlayer[] = []
  for (const player of players) {
    if (!player.id || seen.has(player.id)) continue
    seen.add(player.id)
    unique.push(player)
  }
  return unique
}

function sameMembers(left: Iterable<string>, right: Iterable<string>): boolean {
  const a = [...left].sort()
  const b = [...right].sort()
  return a.length === b.length && a.every((id, index) => id === b[index])
}

function chooseGoalkeeper(
  keepers: HalftimeSuggestionPlayer[],
  onField: Set<string>,
  keepGoalkeeper: boolean,
): { goalkeeper: HalftimeSuggestionPlayer | null; stays: boolean } {
  if (keepers.length === 0) return { goalkeeper: null, stays: false }

  const onFieldInGoal = keepers.filter((player) => player.inGoal && onField.has(player.id))
  if (keepGoalkeeper && onFieldInGoal.length > 0) {
    return { goalkeeper: [...onFieldInGoal].sort(byMostMinutes)[0] ?? null, stays: true }
  }

  const onFieldKeepers = keepers.filter((player) => onField.has(player.id))
  if (keepGoalkeeper && onFieldKeepers.length > 0) {
    return { goalkeeper: [...onFieldKeepers].sort(byMostMinutes)[0] ?? null, stays: true }
  }

  const ranked = [...keepers].sort(compareHalftimeFairness)
  return { goalkeeper: ranked[0] ?? null, stays: false }
}

export function suggestNextPeriodLineup(input: HalftimeSuggestionInput): HalftimeSuggestion {
  const max = Math.max(0, Math.floor(input.maxFieldPlayers))
  const players = uniquePlayers(input.players)
  const onField = new Set(input.onFieldIds)
  const available = players.filter((player) => player.attending && !player.sentOff)
  const availableIds = new Set(available.map((player) => player.id))

  const empty: HalftimeSuggestion = {
    playerIds: [],
    goalkeeperId: null,
    goalkeeperStays: false,
    bringOn: [],
    comeOff: [],
    unchanged: onField.size === 0,
  }
  if (max === 0 || available.length === 0) {
    const comeOff = players.filter((player) => onField.has(player.id)).sort(byMostMinutes)
    return {
      ...empty,
      comeOff,
      unchanged: onField.size === 0,
    }
  }

  const keepers = available.filter((player) => player.canKeep || player.inGoal)
  const { goalkeeper, stays } = chooseGoalkeeper(keepers, onField, input.keepGoalkeeper)
  const outfieldSlots = max - (goalkeeper ? 1 : 0)
  const outfield = available
    .filter((player) => player.id !== goalkeeper?.id)
    .sort(compareHalftimeFairness)
    .slice(0, Math.max(0, outfieldSlots))

  const playerIds = [...(goalkeeper ? [goalkeeper.id] : []), ...outfield.map((player) => player.id)]
  const chosen = new Set(playerIds)
  const chosenPlayers = playerIds
    .map((id) => available.find((player) => player.id === id))
    .filter((player): player is HalftimeSuggestionPlayer => player != null)

  const bringOn = chosenPlayers
    .filter((player) => !onField.has(player.id))
    .sort(compareHalftimeFairness)
  const comeOff = players
    .filter((player) => onField.has(player.id) && !chosen.has(player.id))
    .sort(byMostMinutes)

  const onFieldAvailable = [...onField].filter((id) => availableIds.has(id))

  return {
    playerIds,
    goalkeeperId: goalkeeper?.id ?? null,
    goalkeeperStays: stays,
    bringOn,
    comeOff,
    unchanged: comeOff.length === 0 && sameMembers(onFieldAvailable, playerIds),
  }
}

export function halftimeSuggestionPlayer(input: {
  id: string
  name: string
  attending: boolean
  sentOff?: boolean
  didNotStart?: boolean
  fieldSeconds?: number
  gkSeconds?: number
  matchPosition?: string
  primaryPosition?: string
  secondaryPosition?: string
}): HalftimeSuggestionPlayer {
  const inGoal = isGoalkeeperPosition(input.matchPosition)
  const canKeep =
    inGoal ||
    isGoalkeeperPosition(input.primaryPosition) ||
    isGoalkeeperPosition(input.secondaryPosition)
  const field = Number.isFinite(input.fieldSeconds) ? Math.max(0, input.fieldSeconds ?? 0) : 0
  const gk = Number.isFinite(input.gkSeconds) ? Math.max(0, input.gkSeconds ?? 0) : 0
  return {
    id: input.id,
    name: input.name,
    attending: input.attending,
    sentOff: Boolean(input.sentOff),
    didNotStart: Boolean(input.didNotStart),
    playedSeconds: field + gk,
    inGoal,
    canKeep,
  }
}

/**
 * Drop players who are leaving, keep everyone else in the slot they already
 * occupy, and fill the openings. The goalkeeper goes to the GK slot.
 */
export function placeSuggestedLineup(input: {
  slots: FormationSlot[]
  current: Record<string, string | null>
  playerIds: string[]
  goalkeeperId: string | null
  players: Array<{ id: string; matchPosition?: string; position?: string }>
}): Record<string, string | null> {
  const chosen = new Set(input.playerIds)
  const next: Record<string, string | null> = {}
  for (const slot of input.slots) {
    const playerId = input.current[slot.id] ?? null
    next[slot.id] = playerId && chosen.has(playerId) ? playerId : null
  }

  const goalkeeperId = input.goalkeeperId
  const gkSlot = input.slots.find((slot) => slot.role === 'GK')
  if (gkSlot && goalkeeperId && chosen.has(goalkeeperId)) {
    for (const slot of input.slots) {
      if (next[slot.id] === goalkeeperId) next[slot.id] = null
    }
    next[gkSlot.id] = goalkeeperId
  }

  const placed = new Set(Object.values(next).filter((id): id is string => Boolean(id)))
  const needSlot = input.playerIds.filter((id) => !placed.has(id))
  const emptySlots = input.slots.filter((slot) => !next[slot.id])
  if (needSlot.length === 0 || emptySlots.length === 0) return next

  const partial = buildAssignmentsFromStarters(
    { id: 'halftime-openings', label: 'Openings', format: '7v7', slots: emptySlots },
    needSlot.map((id) => {
      const player = input.players.find((entry) => entry.id === id)
      const keeping = id === goalkeeperId
      return {
        id,
        matchPosition: keeping ? 'GK' : player?.matchPosition,
        position: keeping ? 'GK' : player?.position,
      }
    }),
    Object.fromEntries(needSlot.map((id) => [id, true])),
  )
  for (const slot of emptySlots) next[slot.id] = partial[slot.id] ?? null
  return next
}
