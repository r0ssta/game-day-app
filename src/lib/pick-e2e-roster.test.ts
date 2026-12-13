import { describe, expect, it } from 'vitest'
import { pickE2eSeasonRoster, type E2eRosterGroup } from '../../e2e/pick-e2e-roster'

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
  seasonId: 'thin',
  status: 'active',
  players: [player('only')],
}

describe('pickE2eSeasonRoster', () => {
  it('uses the requested season when that roster has two players', () => {
    expect(pickE2eSeasonRoster([indoor, archived], 'fall')?.seasonId).toBe('fall')
  })

  it('skips a requested season that does not have two players', () => {
    expect(pickE2eSeasonRoster([thin, archived], 'thin')?.seasonId).toBe('fall')
  })

  it('prefers an active season over a larger archived roster', () => {
    expect(pickE2eSeasonRoster([archived, indoor], null)?.seasonId).toBe('indoor')
  })

  it('uses an archived roster when no active season has two players', () => {
    expect(pickE2eSeasonRoster([thin, archived], null)?.seasonId).toBe('fall')
  })

  it('returns null when every season has fewer than two players', () => {
    expect(pickE2eSeasonRoster([thin], null)).toBeNull()
    expect(pickE2eSeasonRoster([], 'fall')).toBeNull()
  })
})