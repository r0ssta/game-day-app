import { describe, expect, it } from 'vitest'
import {
  INDOOR_HALF_LENGTH_STEP_MINUTES,
  MAX_HALF_LENGTH_MINUTES,
  MIN_HALF_LENGTH_MINUTES,
  stepHalfLengthMinutes,
} from './match-clock'
import {
  INDOOR_PERIOD_LENGTH_MINUTES,
  resolveMatchFormatDefaults,
  supportsThreePeriodFormat,
} from './match-periods'

describe('indoor match clock', () => {
  it('defaults an indoor season to two 20-minute halves', () => {
    expect(
      resolveMatchFormatDefaults({
        tournamentGame: false,
        ageGroup: 'U9/U10',
        venue: 'indoor',
      }),
    ).toEqual({ totalPeriods: 2, periodLengthMinutes: INDOOR_PERIOD_LENGTH_MINUTES })
    expect(INDOOR_PERIOD_LENGTH_MINUTES).toBe(20)
  })

  it('does not offer three periods for indoor ages or an indoor season', () => {
    expect(supportsThreePeriodFormat({ ageGroup: 'U9/U10', teamFormat: '7v7' })).toBe(false)
    expect(supportsThreePeriodFormat({ ageGroup: 'HS', teamFormat: '6v6' })).toBe(false)
    expect(
      supportsThreePeriodFormat({ ageGroup: 'U9', teamFormat: '7v7', venue: 'indoor' }),
    ).toBe(false)
    expect(supportsThreePeriodFormat({ ageGroup: 'U9', teamFormat: '7v7', venue: 'outdoor' })).toBe(
      true,
    )
  })

  it('keeps outdoor defaults', () => {
    expect(
      resolveMatchFormatDefaults({
        tournamentGame: false,
        ageGroup: 'U13',
        venue: 'outdoor',
      }),
    ).toEqual({ totalPeriods: 2, periodLengthMinutes: 30 })
    expect(
      resolveMatchFormatDefaults({
        tournamentGame: false,
        ageGroup: 'U10',
        venue: 'outdoor',
      }),
    ).toEqual({ totalPeriods: 3, periodLengthMinutes: 18 })
  })

  it('steps indoor length by one minute inside 5–90', () => {
    expect(INDOOR_HALF_LENGTH_STEP_MINUTES).toBe(1)
    expect(stepHalfLengthMinutes(20, 1, 1)).toBe(21)
    expect(stepHalfLengthMinutes(20, -1, 1)).toBe(19)
    expect(stepHalfLengthMinutes(MIN_HALF_LENGTH_MINUTES, -1, 1)).toBe(MIN_HALF_LENGTH_MINUTES)
    expect(stepHalfLengthMinutes(MAX_HALF_LENGTH_MINUTES, 1, 1)).toBe(MAX_HALF_LENGTH_MINUTES)
  })
})
