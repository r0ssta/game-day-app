import { describe, expect, it } from 'vitest'
import {
  AGE_GROUPS,
  INDOOR_AGE_GROUPS,
  OUTDOOR_AGE_GROUPS,
  formatForAgeGroup,
  formatTeamDisplayName,
  playerAgeGroupsForTeam,
  showsCorners,
  venueForAgeGroup,
  type AgeGroup,
} from './age-groups'
import { getDefaultFormationId, getFormationById } from './formations'
import { getMaxFieldPlayers } from './lineup'
import type { TeamFormat } from './team-format'

const FORMAT_BY_AGE_GROUP: Record<AgeGroup, TeamFormat> = {
  U9: '7v7',
  U10: '7v7',
  U11: '9v9',
  U12: '9v9',
  U13: '11v11',
  U14: '11v11',
  U15: '11v11',
  U16: '11v11',
  'U9/U10': '7v7',
  'U11/U12': '7v7',
  'U13/U14': '6v6',
  HS: '6v6',
}

describe('formatForAgeGroup', () => {
  it.each(AGE_GROUPS)('%s uses the club format for that age', (ageGroup) => {
    expect(formatForAgeGroup(ageGroup)).toBe(FORMAT_BY_AGE_GROUP[ageGroup])
  })

  it('maps outdoor ages the same way as before', () => {
    expect(formatForAgeGroup('U9')).toBe('7v7')
    expect(formatForAgeGroup('U10')).toBe('7v7')
    expect(formatForAgeGroup('U11')).toBe('9v9')
    expect(formatForAgeGroup('U12')).toBe('9v9')
    expect(formatForAgeGroup('U13')).toBe('11v11')
    expect(formatForAgeGroup('U16')).toBe('11v11')
  })

  it('maps indoor bands to 7v7 and 6v6', () => {
    expect(formatForAgeGroup('U9/U10')).toBe('7v7')
    expect(formatForAgeGroup('U11/U12')).toBe('7v7')
    expect(formatForAgeGroup('U13/U14')).toBe('6v6')
    expect(formatForAgeGroup('HS')).toBe('6v6')
  })

  it('gives every age group a default formation whose slot count matches the format', () => {
    for (const ageGroup of AGE_GROUPS) {
      const format = formatForAgeGroup(ageGroup)
      const maxOnField = getMaxFieldPlayers(format)
      const formation = getFormationById(getDefaultFormationId(format), format)
      expect(formation.format).toBe(format)
      expect(formation.slots).toHaveLength(maxOnField)
    }
  })
})

describe('indoor age groups', () => {
  it('labels High School and prefixes the team name', () => {
    expect(formatTeamDisplayName('Velocity', 'HS')).toBe('High School Velocity')
    expect(formatTeamDisplayName('Velocity', 'U9/U10')).toBe('U9/U10 Velocity')
    expect(formatTeamDisplayName('High School Velocity', 'HS')).toBe('High School Velocity')
  })

  it('treats indoor bands as indoor and birth years as outdoor', () => {
    for (const group of INDOOR_AGE_GROUPS) expect(venueForAgeGroup(group)).toBe('indoor')
    for (const group of OUTDOOR_AGE_GROUPS) expect(venueForAgeGroup(group)).toBe('outdoor')
  })

  it('pulls both birth years into an indoor band', () => {
    expect(playerAgeGroupsForTeam('U9/U10')).toEqual(['U9', 'U10'])
    expect(playerAgeGroupsForTeam('U11/U12')).toEqual(['U11', 'U12'])
    expect(playerAgeGroupsForTeam('U13/U14')).toEqual(['U13', 'U14'])
    expect(playerAgeGroupsForTeam('HS')).toEqual(['U15', 'U16'])
    expect(playerAgeGroupsForTeam('U13')).toEqual(['U13'])
  })

  it('hides corners for an indoor season or indoor team', () => {
    expect(showsCorners({ venue: 'indoor', ageGroup: 'U13' })).toBe(false)
    expect(showsCorners({ venue: 'outdoor', ageGroup: 'U13/U14' })).toBe(false)
    expect(showsCorners({ venue: 'outdoor', ageGroup: 'U13' })).toBe(true)
  })
})
