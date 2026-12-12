import type { MatchPeriod, TotalPeriods } from '@/types/match'
import type { DbMatch } from '@/types/database'
import { normalizeAgeGroup, venueForAgeGroup, type Venue } from '@/lib/age-groups'
import type { TeamFormat } from '@/lib/team-format'
import { isBasketballTeam } from '@/lib/sport'

export type { TotalPeriods }

export const PERIOD_LENGTH_OPTIONS_HALVES = [25, 30, 35, 40, 45] as const
export const PERIOD_LENGTH_OPTIONS_THREES = [15, 18, 20, 25, 30] as const

/** Indoor regulation is two 20-minute halves. */
export const INDOOR_PERIOD_LENGTH_MINUTES = 20

/** Three-period league format is only for outdoor U9/U10 (7v7). */
export function supportsThreePeriodFormat(input: {
  ageGroup?: string | null
  teamFormat?: TeamFormat | null
  venue?: Venue | string | null
}): boolean {
  if (input.venue === 'indoor' || venueForAgeGroup(input.ageGroup) === 'indoor') return false
  const age = normalizeAgeGroup(input.ageGroup)
  if (age === 'U9' || age === 'U10') return true
  // Age missing on older records — allow 7v7 as a fallback.
  if (!age && input.teamFormat === '7v7') return true
  return false
}

export const BASKETBALL_QUARTER_MINUTES = 8

export const PERIOD_LENGTH_OPTIONS_QUARTERS = [6, 8, 10, 12] as const

export function isTotalPeriods(value: unknown): value is TotalPeriods {
  return value === 2 || value === 3 || value === 4
}

/** Keep 2, 3, or 4. Anything else is two halves. */
export function coerceTotalPeriods(value: unknown): TotalPeriods {
  return isTotalPeriods(value) ? value : 2
}

export function defaultPeriodLengthMinutes(totalPeriods: TotalPeriods): number {
  if (totalPeriods === 4) return BASKETBALL_QUARTER_MINUTES
  return totalPeriods === 3 ? 18 : 30
}

export function periodLengthOptions(totalPeriods: TotalPeriods): readonly number[] {
  if (totalPeriods === 4) return PERIOD_LENGTH_OPTIONS_QUARTERS
  return totalPeriods === 3 ? PERIOD_LENGTH_OPTIONS_THREES : PERIOD_LENGTH_OPTIONS_HALVES
}

export function periodIndexToCode(index: number): MatchPeriod {
  if (index <= 1) return '1st'
  if (index === 2) return '2nd'
  if (index === 3) return '3rd'
  if (index === 4) return '4th'
  return 'OT'
}

export function periodCodeToIndex(period: MatchPeriod | string | null | undefined): number {
  if (period === '2nd') return 2
  if (period === '3rd') return 3
  if (period === '4th') return 4
  if (period === 'OT') return 5
  return 1
}

export function resolveTotalPeriods(match: Pick<DbMatch, 'total_periods'> | null | undefined): TotalPeriods {
  return coerceTotalPeriods(match?.total_periods)
}

export function resolvePeriodLengthMinutes(
  match: Pick<DbMatch, 'period_length' | 'half_length'> | null | undefined,
  fallback = 30,
): number {
  const fromPeriod = match?.period_length
  if (typeof fromPeriod === 'number' && fromPeriod > 0) return fromPeriod
  const fromHalf = match?.half_length
  if (typeof fromHalf === 'number' && fromHalf > 0) return fromHalf
  return fallback
}

export function resolveCurrentPeriod(
  match: Pick<DbMatch, 'current_period' | 'period'> | null | undefined,
): number {
  if (typeof match?.current_period === 'number' && match.current_period >= 1) {
    return Math.min(5, match.current_period)
  }
  return periodCodeToIndex(match?.period)
}

/** Compact clock badge: "1H"/"2H", "P1", or "Q1"–"Q4" / "OT". */
export function formatPeriodShort(currentPeriod: number, totalPeriods: TotalPeriods): string {
  if (totalPeriods === 4) {
    if (currentPeriod >= 5) return 'OT'
    return `Q${Math.min(Math.max(1, currentPeriod), 4)}`
  }
  if (totalPeriods === 2) {
    return currentPeriod <= 1 ? '1H' : '2H'
  }
  return `P${Math.min(Math.max(1, currentPeriod), totalPeriods)}`
}

/** Feed / recap prefix: 1H/2H, P1/P2/P3, then ET1/ET2 past regulation. */
export function formatFeedPeriodPrefix(
  periodIndex: number,
  totalPeriods?: number | null,
): string {
  const planned = coerceTotalPeriods(totalPeriods)
  if (periodIndex >= 1 && periodIndex <= planned) {
    return formatPeriodShort(periodIndex, planned)
  }
  if (planned === 4 && periodIndex >= 5) return 'OT'
  const extraHalf = periodIndex - planned
  if (extraHalf === 1 || extraHalf === 2) return extraTimePeriodShort(extraHalf)
  return `${Math.max(1, periodIndex)}`
}

/** Player-stat column labels: "1st half"/"2nd half", or "1st"/"2nd"/"3rd". */
export function formatPlayerStatPeriodLabel(
  periodIndex: number,
  totalPeriods?: number | null,
): string {
  const planned = coerceTotalPeriods(totalPeriods)
  if (planned === 4 && periodIndex >= 1 && periodIndex <= 4) {
    return `Q${periodIndex}`
  }
  if (planned === 4 && periodIndex >= 5) return 'OT'
  if (planned === 3 && periodIndex >= 1 && periodIndex <= 3) {
    return periodIndex === 1 ? '1st' : periodIndex === 2 ? '2nd' : '3rd'
  }
  if (periodIndex === 1) return '1st half'
  if (periodIndex === 2) return '2nd half'
  return formatFeedPeriodPrefix(periodIndex, planned)
}

export function formatPeriodLong(currentPeriod: number, totalPeriods: TotalPeriods): string {
  if (totalPeriods === 4) {
    if (currentPeriod >= 5) return 'Overtime'
    const quarter = Math.min(Math.max(1, currentPeriod), 4)
    return `Quarter ${quarter}`
  }
  if (totalPeriods === 2) {
    return currentPeriod <= 1 ? '1st Half' : '2nd Half'
  }
  return `Period ${Math.min(Math.max(1, currentPeriod), totalPeriods)}`
}

export function extraTimePeriodLabel(half: 1 | 2): string {
  return half === 1 ? 'Extra Time 1st' : 'Extra Time 2nd'
}

export function extraTimePeriodShort(half: 1 | 2): string {
  return half === 1 ? 'ET1' : 'ET2'
}

export function startExtraTimeButtonLabel(half: 1 | 2): string {
  return `Start ${extraTimePeriodLabel(half)}`
}

export function endExtraTimeButtonLabel(half: 1 | 2): string {
  return `End ${extraTimePeriodLabel(half)}`
}

export function startPeriodButtonLabel(currentPeriod: number, totalPeriods: TotalPeriods): string {
  return `Start ${formatPeriodLong(currentPeriod, totalPeriods)}`
}

export function endPeriodButtonLabel(
  currentPeriod: number,
  totalPeriods: TotalPeriods,
): string {
  if (currentPeriod >= totalPeriods) return 'End of Game'
  return `End ${formatPeriodLong(currentPeriod, totalPeriods)}`
}

export function intermissionTitle(endedPeriod: number, totalPeriods: TotalPeriods): string {
  if (totalPeriods === 2) return 'Halftime Setup'
  if (totalPeriods === 4) {
    if (endedPeriod >= 4) return 'Overtime lineup'
    return `Break · After Quarter ${endedPeriod}`
  }
  return `Break · After Period ${endedPeriod}`
}

export function nextPeriodLineupTitle(nextPeriod: number, totalPeriods: TotalPeriods): string {
  if (totalPeriods === 2) return '2nd Half Lineup'
  return `Period ${nextPeriod} Lineup`
}

export function startNextPeriodButtonLabel(nextPeriod: number, totalPeriods: TotalPeriods): string {
  return startPeriodButtonLabel(nextPeriod, totalPeriods)
}

/** Total regulation minutes for equal-play / sub math. */
export function totalMatchMinutes(totalPeriods: TotalPeriods, periodLengthMinutes: number): number {
  return Math.max(1, totalPeriods) * Math.max(1, Math.round(periodLengthMinutes))
}

/**
 * Resolve setup defaults when tournament / age-eligibility changes.
 * - Tournament → always 2 halves
 * - U9/U10 league → 3×18
 * - Everyone else → 2 halves
 */
export function resolveMatchFormatDefaults(input: {
  tournamentGame: boolean
  ageGroup?: string | null
  teamFormat?: TeamFormat | null
  venue?: Venue | string | null
  sport?: string | null
}): { totalPeriods: TotalPeriods; periodLengthMinutes: number } {
  if (isBasketballTeam({ sport: input.sport, format: input.teamFormat })) {
    return { totalPeriods: 4, periodLengthMinutes: BASKETBALL_QUARTER_MINUTES }
  }
  if (input.venue === 'indoor' || venueForAgeGroup(input.ageGroup) === 'indoor') {
    return { totalPeriods: 2, periodLengthMinutes: INDOOR_PERIOD_LENGTH_MINUTES }
  }
  if (input.tournamentGame || !supportsThreePeriodFormat(input)) {
    return {
      totalPeriods: 2,
      periodLengthMinutes: defaultPeriodLengthMinutes(2),
    }
  }
  return {
    totalPeriods: 3,
    periodLengthMinutes: defaultPeriodLengthMinutes(3),
  }
}

/** True when regulation has ended and the coach is on an intermission lineup screen. */
export function isIntermissionSetup(input: {
  periodClockStarted: boolean
  currentPeriod: number
  totalPeriods: TotalPeriods
  hasIntermissionLineup: boolean
}): boolean {
  return (
    input.hasIntermissionLineup &&
    !input.periodClockStarted &&
    input.currentPeriod >= 1 &&
    input.currentPeriod < input.totalPeriods
  )
}
