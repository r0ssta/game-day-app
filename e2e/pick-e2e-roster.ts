export type E2eRosterPlayer = { id: string; label: string }

export type E2eRosterGroup = {
  seasonId: string
  status: string | null
  players: E2eRosterPlayer[]
}

/**
 * Match rows have to use the club's active season. Players can come from an
 * older roster when that season does not list them yet.
 */
export function playersForActiveSeason(
  groups: E2eRosterGroup[],
  activeSeasonId: string,
): E2eRosterPlayer[] {
  const onActive = groups.find((group) => group.seasonId === activeSeasonId)?.players ?? []
  if (onActive.length >= 2) return onActive.slice(0, 5)

  const ordered = [
    ...groups.filter((group) => group.seasonId === activeSeasonId),
    ...groups.filter((group) => group.seasonId !== activeSeasonId),
  ]
  const seen = new Set<string>()
  const players: E2eRosterPlayer[] = []
  for (const group of ordered) {
    for (const player of group.players) {
      if (seen.has(player.id)) continue
      seen.add(player.id)
      players.push(player)
      if (players.length >= 5) return players
    }
  }
  return players
}
