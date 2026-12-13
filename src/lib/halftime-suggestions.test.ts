import { describe, expect, it } from 'vitest'
import { buildAssignmentsFromStarters, getFormationById } from '@/lib/formations'
import {
  compareHalftimeFairness,
  placeSuggestedLineup,
  suggestNextPeriodLineup,
  type HalftimeSuggestionPlayer,
} from '@/lib/halftime-suggestions'

const MIN = 60

function player(
  partial: Partial<HalftimeSuggestionPlayer> & Pick<HalftimeSuggestionPlayer, 'id' | 'name'>,
): HalftimeSuggestionPlayer {
  return {
    attending: true,
    sentOff: false,
    didNotStart: false,
    playedSeconds: 25 * MIN,
    inGoal: false,
    canKeep: false,
    ...partial,
  }
}

describe('compareHalftimeFairness', () => {
  it('puts fewer minutes ahead of a player who did not start', () => {
    const starter = player({ id: 'starter', name: 'Finn', playedSeconds: 5 * MIN })
    const sub = player({
      id: 'sub',
      name: 'Gina',
      playedSeconds: 20 * MIN,
      didNotStart: true,
    })
    expect(compareHalftimeFairness(starter, sub)).toBeLessThan(0)
  })

  it('breaks a visible minute tie toward the player who did not start', () => {
    const starter = player({ id: 'starter', name: 'Aaron', playedSeconds: 25 * MIN + 40 })
    const sub = player({
      id: 'sub',
      name: 'Gina',
      playedSeconds: 25 * MIN + 10,
      didNotStart: true,
    })
    expect(compareHalftimeFairness(sub, starter)).toBeLessThan(0)
  })
})

describe('suggestNextPeriodLineup', () => {
  const field = ['ivy', 'aaron', 'bella', 'chris', 'dana', 'evan', 'finn']

  function evenHalf() {
    return [
      player({ id: 'ivy', name: 'Ivy', inGoal: true, canKeep: true }),
      player({ id: 'aaron', name: 'Aaron' }),
      player({ id: 'bella', name: 'Bella' }),
      player({ id: 'chris', name: 'Chris' }),
      player({ id: 'dana', name: 'Dana' }),
      player({ id: 'evan', name: 'Evan' }),
      player({ id: 'finn', name: 'Finn' }),
      player({ id: 'gina', name: 'Gina', playedSeconds: 0, didNotStart: true }),
      player({ id: 'hank', name: 'Hank', playedSeconds: 0, didNotStart: true }),
    ]
  }

  it('brings on the players who did not start when the half was even', () => {
    const suggestion = suggestNextPeriodLineup({
      players: evenHalf(),
      onFieldIds: field,
      maxFieldPlayers: 7,
      keepGoalkeeper: true,
    })

    expect(suggestion.goalkeeperId).toBe('ivy')
    expect(suggestion.goalkeeperStays).toBe(true)
    expect(suggestion.playerIds).toEqual([
      'ivy',
      'gina',
      'hank',
      'aaron',
      'bella',
      'chris',
      'dana',
    ])
    expect(suggestion.bringOn.map((player) => player.id)).toEqual(['gina', 'hank'])
    expect(suggestion.comeOff.map((player) => player.id)).toEqual(['evan', 'finn'])
    expect(suggestion.unchanged).toBe(false)
  })

  it('ranks a short shift ahead of a longer one from a player who did not start', () => {
    const players = evenHalf().map((entry) => {
      if (entry.id === 'finn') return { ...entry, playedSeconds: 5 * MIN }
      if (entry.id === 'gina') return { ...entry, playedSeconds: 20 * MIN }
      return entry
    })
    const suggestion = suggestNextPeriodLineup({
      players,
      onFieldIds: field,
      maxFieldPlayers: 7,
      keepGoalkeeper: true,
    })
    const finn = suggestion.playerIds.indexOf('finn')
    const gina = suggestion.playerIds.indexOf('gina')
    expect(finn).toBeGreaterThan(0)
    expect(gina).toBeGreaterThan(finn)
  })

  it('keeps the goalkeeper who is already in', () => {
    const players = [
      ...evenHalf(),
      player({
        id: 'jade',
        name: 'Jade',
        playedSeconds: 0,
        didNotStart: true,
        canKeep: true,
      }),
    ]
    const suggestion = suggestNextPeriodLineup({
      players,
      onFieldIds: field,
      maxFieldPlayers: 7,
      keepGoalkeeper: true,
    })
    expect(suggestion.goalkeeperId).toBe('ivy')
    expect(suggestion.goalkeeperStays).toBe(true)
    expect(suggestion.bringOn.map((player) => player.id)).toContain('jade')
    expect(suggestion.comeOff.map((player) => player.id)).not.toContain('ivy')
  })

  it('does not hand the gloves to a field player who is only a roster goalkeeper', () => {
    const players = evenHalf().map((entry) =>
      entry.id === 'chris' ? { ...entry, canKeep: true } : entry,
    )
    const suggestion = suggestNextPeriodLineup({
      players,
      onFieldIds: field,
      maxFieldPlayers: 7,
      keepGoalkeeper: true,
    })
    expect(suggestion.goalkeeperId).toBe('ivy')
  })

  it('gives the gloves to the keeper with the least time when keepers rotate', () => {
    const players = [
      ...evenHalf(),
      player({
        id: 'jade',
        name: 'Jade',
        playedSeconds: 0,
        didNotStart: true,
        canKeep: true,
      }),
    ]
    const suggestion = suggestNextPeriodLineup({
      players,
      onFieldIds: field,
      maxFieldPlayers: 7,
      keepGoalkeeper: false,
    })
    expect(suggestion.goalkeeperId).toBe('jade')
    expect(suggestion.goalkeeperStays).toBe(false)
    expect(suggestion.playerIds[0]).toBe('jade')
    expect(suggestion.comeOff.map((player) => player.id)).toContain('ivy')
  })

  it('leaves a sent-off or absent player out of the next lineup', () => {
    const players = evenHalf().map((entry) => {
      if (entry.id === 'hank') return { ...entry, sentOff: true }
      if (entry.id === 'gina') return { ...entry, attending: false }
      return entry
    })
    const suggestion = suggestNextPeriodLineup({
      players,
      onFieldIds: field,
      maxFieldPlayers: 7,
      keepGoalkeeper: true,
    })
    expect(suggestion.playerIds).not.toContain('hank')
    expect(suggestion.playerIds).not.toContain('gina')
    expect(suggestion.bringOn).toHaveLength(0)
    expect(suggestion.unchanged).toBe(true)
  })

  it('suggests a full lineup when the field has been cleared', () => {
    const suggestion = suggestNextPeriodLineup({
      players: evenHalf(),
      onFieldIds: [],
      maxFieldPlayers: 7,
      keepGoalkeeper: true,
    })
    expect(suggestion.comeOff).toHaveLength(0)
    expect(suggestion.bringOn.map((player) => player.id)).toEqual([
      'gina',
      'hank',
      'aaron',
      'bella',
      'chris',
      'dana',
      'ivy',
    ])
    expect(suggestion.playerIds[0]).toBe('ivy')
    expect(suggestion.unchanged).toBe(false)
  })

  it('reports unchanged when the pitch already matches', () => {
    const suggestion = suggestNextPeriodLineup({
      players: evenHalf(),
      onFieldIds: ['ivy', 'gina', 'hank', 'aaron', 'bella', 'chris', 'dana'],
      maxFieldPlayers: 7,
      keepGoalkeeper: true,
    })
    expect(suggestion.unchanged).toBe(true)
    expect(suggestion.bringOn).toHaveLength(0)
    expect(suggestion.comeOff).toHaveLength(0)
  })

  it('locks the chosen goalkeeper into the goal slot ahead of another keeper', () => {
    const players = [
      player({ id: 'ivy', name: 'Ivy', inGoal: true, canKeep: true, playedSeconds: 25 * MIN }),
      player({ id: 'jade', name: 'Jade', inGoal: true, canKeep: true, playedSeconds: 0, didNotStart: true }),
      player({ id: 'aaron', name: 'Aaron', playedSeconds: 0, didNotStart: true }),
      player({ id: 'bella', name: 'Bella', playedSeconds: 0, didNotStart: true }),
      player({ id: 'chris', name: 'Chris', playedSeconds: 0, didNotStart: true }),
      player({ id: 'dana', name: 'Dana', playedSeconds: 0, didNotStart: true }),
      player({ id: 'evan', name: 'Evan', playedSeconds: 0, didNotStart: true }),
    ]
    const suggestion = suggestNextPeriodLineup({
      players,
      onFieldIds: ['ivy'],
      maxFieldPlayers: 7,
      keepGoalkeeper: true,
    })
    const formation = getFormationById('2-3-1', '7v7')
    const ordered = suggestion.playerIds.map((id) => {
      const entry = players.find((player) => player.id === id)
      return {
        id,
        matchPosition: id === suggestion.goalkeeperId ? 'GK' : 'CM',
        position: entry?.canKeep ? 'GK' : 'CM',
      }
    })
    const assignments = buildAssignmentsFromStarters(
      formation,
      ordered,
      Object.fromEntries(suggestion.playerIds.map((id) => [id, true])),
    )
    expect(assignments.gk).toBe('ivy')
  })
})

describe('placeSuggestedLineup', () => {
  it('keeps players who are staying in their current slots', () => {
    const formation = getFormationById('2-2-1', '6v6')
    const current = {
      gk: 'ivy',
      'def-l': 'aaron',
      'def-r': 'bella',
      'mid-l': 'chris',
      'mid-r': 'dana',
      fwd: 'evan',
    }
    const next = placeSuggestedLineup({
      slots: formation.slots,
      current,
      playerIds: ['ivy', 'gina', 'hank', 'aaron', 'bella', 'chris'],
      goalkeeperId: 'ivy',
      players: [
        { id: 'ivy', matchPosition: 'GK', position: 'GK' },
        { id: 'aaron', matchPosition: 'CB', position: 'CB' },
        { id: 'bella', matchPosition: 'CB', position: 'CB' },
        { id: 'chris', matchPosition: 'CM', position: 'CM' },
        { id: 'gina', matchPosition: 'ST', position: 'ST' },
        { id: 'hank', matchPosition: 'CM', position: 'CM' },
      ],
    })
    expect(next.gk).toBe('ivy')
    expect(next['def-l']).toBe('aaron')
    expect(next['def-r']).toBe('bella')
    expect(next['mid-l']).toBe('chris')
    expect(next['mid-r']).not.toBe('dana')
    expect(next.fwd).not.toBe('evan')
    expect(Object.values(next).sort()).toEqual(['aaron', 'bella', 'chris', 'gina', 'hank', 'ivy'])
  })
})
