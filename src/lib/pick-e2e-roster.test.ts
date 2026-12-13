import { describe, expect, it } from 'vitest'
import { playersForActiveSeason, type E2eRosterGroup } from '../../e2e/pick-e2e-roster'

const player = (id: string): E2eRosterGroup['players'][number] => ({ id, label: id })

const archived: E2eRosterGroup = {
  seasonId: 'fall',
  status: 'archived',
  players: [player('a'), player('b'), player('c')],
}
const indoor: E2eRosterGroup = {
  seasonId: 'indoor',
  status: 'active',
  players: [player('d'), player('e')],
}
const thin: E2eRosterGroup = {
  seasonId: 'indoor',
  status: 'active',
  players: [player('only')],
}

describe('playersForActiveSeason', () => {
  it('uses the active season roster when it already has two players', () => {
    expect(playersForActiveSeason([archived, indoor], 'indoor').map((entry) => entry.id)).toEqual([
      'd',
      'e',
    ])
  })

  it('borrows players from an older roster when the active season is short', () => {
    expect(playersForActiveSeason([thin, archived], 'indoor').map((entry) => entry.id)).toEqual([
      'only',
      'a',
      'b',
      'c',
    ])
  })

  it('returns an empty list when the team has no roster', () => {
    expect(playersForActiveSeason([], 'indoor')).toEqual([])
  })
})
