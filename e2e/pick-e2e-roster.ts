export type E2eRosterPlayer = { id: string; label: string }

export type E2eRosterGroup = {
  seasonId: string
  status: string | null
  players: E2eRosterPlayer[]
}

/** Prefer the requested season, then an active season, then any season with two players. */
export function pickE2eSeasonRoster(
  groups: E2eRosterGroup[],
  requestedSeasonId: string | null,
): E2eRosterGroup | null {
  const usable = groups.filter((group) => group.players.length >= 2)
  if (requestedSeasonId) {
    const requested = usable.find((group) => group.seasonId === requestedSeasonId)
    if (requested) return requested
  }
  const ranked = [...usable].sort((a, b) => {
    const rank = (status: string | null) => (status === 'active' ? 0 : 1)
    const byStatus = rank(a.status) - rank(b.status)
    if (byStatus !== 0) return byStatus
    return b.players.length - a.players.length
  })
  return ranked[0] ?? null
}
