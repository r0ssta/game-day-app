import { AGE_GROUPS, normalizeAgeGroup, type AgeGroup } from '@/lib/age-groups'
import {
  dbPlayerToRoster,
  type SeasonRosterEntry,
} from '@/lib/supabase-api'
import type { RosterPlayer } from '@/types/match'

export function seasonRosterToPlayers(
  entries: SeasonRosterEntry[],
  teamId: string,
): RosterPlayer[] {
  return entries.map((entry) =>
    dbPlayerToRoster(entry.player, {
      teamId,
      jersey: entry.roster.primary_jersey_number ?? entry.player.jersey,
      isGuest: false,
    }),
  )
}

export function poolPlayerToGuestRoster(
  player: Parameters<typeof dbPlayerToRoster>[0],
  teamId: string,
): RosterPlayer {
  return dbPlayerToRoster(player, {
    teamId,
    jersey: player.jersey,
    isGuest: true,
  })
}

export function resolveTeamAgeGroup(
  ageGroup: string | null | undefined,
  fallback: AgeGroup = 'U13',
): AgeGroup {
  return normalizeAgeGroup(ageGroup) ?? (AGE_GROUPS.includes(fallback) ? fallback : 'U13')
}
