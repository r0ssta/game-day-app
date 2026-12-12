import { BASKETBALL_TEAM_FORMAT, type TeamFormat } from '@/lib/team-format'

export const TEAM_SPORTS = ['soccer', 'basketball'] as const

export type TeamSport = (typeof TEAM_SPORTS)[number]

export function isTeamSport(value: string | null | undefined): value is TeamSport {
  return value === 'soccer' || value === 'basketball'
}

/** Missing sport on older rows is soccer. A 5v5 team is basketball even if sport was not backfilled. */
export function normalizeTeamSport(
  sport: string | null | undefined,
  format?: string | null,
): TeamSport {
  if (sport === 'basketball' || format === BASKETBALL_TEAM_FORMAT) return 'basketball'
  return 'soccer'
}

export function isBasketballTeam(
  team: { sport?: string | null; format?: string | null } | null | undefined,
): boolean {
  return normalizeTeamSport(team?.sport, team?.format) === 'basketball'
}

export function isBasketballFormat(format: TeamFormat | string | null | undefined): boolean {
  return format === BASKETBALL_TEAM_FORMAT
}

export const COURT_POSITIONS = ['Guard', 'Forward', 'Center'] as const

export type CourtPosition = (typeof COURT_POSITIONS)[number]

/** Five starter slots, left to right: two guards, two forwards, center. */
export const BASKETBALL_STARTER_SLOTS: CourtPosition[] = [
  'Guard',
  'Guard',
  'Forward',
  'Forward',
  'Center',
]

export const BASKETBALL_ON_COURT = 5

export const BASKETBALL_FOUL_OUT = 5
