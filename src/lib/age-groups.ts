import type { TeamFormat } from '@/lib/team-format'
import { CLUB_NAME } from '@/lib/branding'

/** Birth-year groups stored on players. Outdoor teams use the same values. */
export const PLAYER_AGE_GROUPS = ['U9', 'U10', 'U11', 'U12', 'U13', 'U14', 'U15', 'U16'] as const

/** Combined bands stored on indoor teams. */
export const INDOOR_AGE_GROUPS = ['U9/U10', 'U11/U12', 'U13/U14', 'HS'] as const

/** Outdoor team ages. Same list as player birth years. */
export const OUTDOOR_AGE_GROUPS = PLAYER_AGE_GROUPS

/** Every age group that can be stored on a team. */
export const AGE_GROUPS = [...OUTDOOR_AGE_GROUPS, ...INDOOR_AGE_GROUPS] as const

export type PlayerAgeGroup = (typeof PLAYER_AGE_GROUPS)[number]
export type IndoorAgeGroup = (typeof INDOOR_AGE_GROUPS)[number]
export type AgeGroup = (typeof AGE_GROUPS)[number]

export const VENUES = ['outdoor', 'indoor'] as const
export type Venue = (typeof VENUES)[number]

export function isPlayerAgeGroup(value: unknown): value is PlayerAgeGroup {
  return typeof value === 'string' && (PLAYER_AGE_GROUPS as readonly string[]).includes(value)
}

export function isIndoorAgeGroup(value: unknown): value is IndoorAgeGroup {
  return typeof value === 'string' && (INDOOR_AGE_GROUPS as readonly string[]).includes(value)
}

export function isAgeGroup(value: unknown): value is AgeGroup {
  return typeof value === 'string' && (AGE_GROUPS as readonly string[]).includes(value)
}

export function normalizePlayerAgeGroup(value: string | null | undefined): PlayerAgeGroup | null {
  if (!value) return null
  const normalized = value.trim().toUpperCase()
  return isPlayerAgeGroup(normalized) ? normalized : null
}

export function normalizeAgeGroup(value: string | null | undefined): AgeGroup | null {
  if (!value) return null
  const normalized = value.trim().toUpperCase()
  return isAgeGroup(normalized) ? normalized : null
}

export function isVenue(value: unknown): value is Venue {
  return value === 'indoor' || value === 'outdoor'
}

export function normalizeVenue(value: string | null | undefined): Venue {
  return value === 'indoor' ? 'indoor' : 'outdoor'
}

export function venueForAgeGroup(ageGroup: string | null | undefined): Venue {
  const group = normalizeAgeGroup(ageGroup)
  return group && isIndoorAgeGroup(group) ? 'indoor' : 'outdoor'
}

export function ageGroupsForVenue(venue: Venue): readonly AgeGroup[] {
  return venue === 'indoor' ? INDOOR_AGE_GROUPS : OUTDOOR_AGE_GROUPS
}

export function defaultAgeGroupForVenue(venue: Venue): AgeGroup {
  return venue === 'indoor' ? 'U9/U10' : 'U13'
}

/** Player birth years that can join a team of this age group. */
export function playerAgeGroupsForTeam(ageGroup: AgeGroup): PlayerAgeGroup[] {
  switch (ageGroup) {
    case 'U9/U10':
      return ['U9', 'U10']
    case 'U11/U12':
      return ['U11', 'U12']
    case 'U13/U14':
      return ['U13', 'U14']
    case 'HS':
      return ['U15', 'U16']
    default:
      return [ageGroup]
  }
}

/** True when an indoor or outdoor team should appear under a player birth year. */
export function teamCoversPlayerAge(
  teamAgeGroup: string | null | undefined,
  playerAgeGroup: string | null | undefined,
): boolean {
  const team = normalizeAgeGroup(teamAgeGroup)
  const player = normalizePlayerAgeGroup(playerAgeGroup)
  if (!team || !player) return false
  return playerAgeGroupsForTeam(team).includes(player)
}

/** Persist a single birth year. Combined indoor labels become the younger year in the band. */
export function playerAgeGroupForWrite(ageGroup: AgeGroup): PlayerAgeGroup {
  if (isPlayerAgeGroup(ageGroup)) return ageGroup
  return playerAgeGroupsForTeam(ageGroup)[0] ?? 'U13'
}

export function showsCornersForVenue(venue: Venue | null | undefined): boolean {
  return normalizeVenue(venue) !== 'indoor'
}

/** Hide corners when the season or the team's age group is indoor. */
export function showsCorners(input: {
  venue?: string | null
  ageGroup?: string | null
}): boolean {
  if (input.venue === 'indoor') return false
  if (venueForAgeGroup(input.ageGroup) === 'indoor') return false
  return true
}

/** Default lineup format by age group. */
export function formatForAgeGroup(ageGroup: AgeGroup): TeamFormat {
  switch (ageGroup) {
    case 'U9':
    case 'U10':
    case 'U9/U10':
    case 'U11/U12':
      return '7v7'
    case 'U11':
    case 'U12':
      return '9v9'
    case 'U13/U14':
    case 'HS':
      return '6v6'
    case 'U13':
    case 'U14':
    case 'U15':
    case 'U16':
      return '11v11'
  }
}

export function ageGroupLabel(ageGroup: AgeGroup): string {
  return ageGroup === 'HS' ? 'High School' : ageGroup
}

export function venueLabel(venue: Venue): string {
  return venue === 'indoor' ? 'Indoor' : 'Outdoor'
}

export function ageGroupFormatHint(ageGroup: AgeGroup): string {
  return `${ageGroupLabel(ageGroup)} · ${formatForAgeGroup(ageGroup)}`
}

/** Stored team name default — age group is shown as a prefix in the UI, not in the DB name. */
export function defaultTeamNameForAgeGroup(
  _ageGroup?: AgeGroup,
  clubName = CLUB_NAME,
): string {
  return clubName
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Labels that may have been typed into a team name, longest first. */
function ageGroupNameTokens(ageGroup?: AgeGroup | null): string[] {
  const groups = ageGroup ? [ageGroup] : [...AGE_GROUPS]
  const tokens = groups.flatMap((group) => {
    const label = ageGroupLabel(group)
    return label === group ? [group] : [label, group]
  })
  return [...new Set(tokens)].sort((a, b) => b.length - a.length)
}

/** Strip a leading/trailing age-group token from a stored team name. */
export function stripAgeGroupFromTeamName(
  name: string,
  ageGroup?: AgeGroup | null,
): string {
  let base = name.trim()
  if (!base) return ''

  for (const token of ageGroupNameTokens(ageGroup)) {
    const escaped = escapeRegExp(token)
    const leading = new RegExp(`^${escaped}\\s+`, 'i')
    const trailing = new RegExp(`\\s+${escaped}$`, 'i')
    base = base.replace(leading, '').replace(trailing, '').trim()
  }
  return base
}

/** Display label: age group in front of the team name everywhere in the UI. */
export function formatTeamDisplayName(
  name: string,
  ageGroup: string | null | undefined,
): string {
  const group = normalizeAgeGroup(ageGroup)
  const base = stripAgeGroupFromTeamName(name, group) || name.trim() || 'Team'
  if (!group) return base
  const label = ageGroupLabel(group)
  if (new RegExp(`^${escapeRegExp(label)}\\b`, 'i').test(base)) return base
  return `${label} ${base}`
}
