import { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, Users } from 'lucide-react'
import { SprocketRosterCsvImport } from '@/components/SprocketRosterCsvImport'
import {
  ageGroupLabel,
  ageGroupsForVenue,
  defaultAgeGroupForVenue,
  formatTeamDisplayName,
  isAgeGroup,
  playerAgeGroupsForTeam,
  venueForAgeGroup,
  type AgeGroup,
  type PlayerAgeGroup,
  type Venue,
} from '@/lib/age-groups'
import { formatPlayerFullName } from '@/lib/player-names'
import { JERSEY_INPUT_PROPS, parseJerseyNumber } from '@/lib/jersey-number'
import { fetchSeasonRosterTeamByPlayerId } from '@/lib/supabase-api'
import type { DbPlayer } from '@/types/database'
import { cn } from '@/lib/utils'

type AgeGroupPoolPanelProps = {
  teams: Array<{ id: string; name: string; ageGroup?: string | null; activeStatus?: boolean }>
  seasonId: string | null
  venue?: Venue
  loadPool: (
    ageGroup: AgeGroup,
    options?: { includeInactive?: boolean },
  ) => Promise<DbPlayer[]>
  onAssignToTeam: (input: {
    seasonId: string
    teamId: string
    playerId: string
    primaryJerseyNumber?: number | null
  }) => Promise<unknown>
  onCreatePoolPlayer: (input: {
    firstName: string
    lastName: string
    jersey: number | null
    ageGroup: AgeGroup
    primaryPosition?: string
    secondaryPosition?: string
  }) => Promise<unknown>
  onSetPlayerActive: (playerId: string, active: boolean) => Promise<unknown>
  onToast: (message: string) => void
}

export function AgeGroupPoolPanel({
  teams,
  seasonId,
  venue = 'outdoor',
  loadPool,
  onAssignToTeam,
  onCreatePoolPlayer,
  onSetPlayerActive,
  onToast,
}: AgeGroupPoolPanelProps) {
  const [ageGroup, setAgeGroup] = useState<AgeGroup>(defaultAgeGroupForVenue(venue))
  const birthYears = playerAgeGroupsForTeam(ageGroup)
  const [birthYear, setBirthYear] = useState<PlayerAgeGroup>(birthYears[0] ?? 'U13')
  const [pool, setPool] = useState<DbPlayer[]>([])
  const [rosterTeamByPlayerId, setRosterTeamByPlayerId] = useState<Map<string, string>>(
    () => new Map(),
  )
  const [loading, setLoading] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [showAssigned, setShowAssigned] = useState(false)
  const activeTeams = useMemo(
    () => teams.filter((team) => team.activeStatus !== false),
    [teams],
  )
  const [assignTeamId, setAssignTeamId] = useState(activeTeams[0]?.id ?? '')
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [jersey, setJersey] = useState('')
  const [busy, setBusy] = useState(false)

  const teamNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const team of teams) {
      map.set(team.id, formatTeamDisplayName(team.name, team.ageGroup))
    }
    return map
  }, [teams])

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const [nextPool, rosterMap] = await Promise.all([
        loadPool(ageGroup, { includeInactive: showArchived }),
        seasonId
          ? fetchSeasonRosterTeamByPlayerId(seasonId)
          : Promise.resolve(new Map<string, string>()),
      ])
      setPool(nextPool)
      setRosterTeamByPlayerId(rosterMap)
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load pool')
    } finally {
      setLoading(false)
    }
  }, [ageGroup, loadPool, onToast, seasonId, showArchived])

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    setAgeGroup(defaultAgeGroupForVenue(venue))
  }, [venue])

  useEffect(() => {
    const years = playerAgeGroupsForTeam(ageGroup)
    setBirthYear((current) => (years.includes(current) ? current : years[0] ?? 'U13'))
  }, [ageGroup])

  const matchingTeams = useMemo(
    () =>
      activeTeams.filter((team) => {
        if (venueForAgeGroup(team.ageGroup) !== venue) return false
        if (!team.ageGroup) return false
        return team.ageGroup === ageGroup
      }),
    [activeTeams, ageGroup, venue],
  )

  useEffect(() => {
    const preferred = matchingTeams[0]?.id ?? ''
    if (!preferred) {
      if (assignTeamId) setAssignTeamId('')
      return
    }
    if (!matchingTeams.some((team) => team.id === assignTeamId)) {
      setAssignTeamId(preferred)
    }
  }, [assignTeamId, matchingTeams])

  const visiblePool = useMemo(() => {
    // Without an active season we can't know assignments — don't treat everyone as free agents.
    if (!seasonId) return []
    return pool.filter((player) => {
      if (!showArchived && !player.active_status) return false
      const rosterTeamId = rosterTeamByPlayerId.get(player.id)
      if (rosterTeamId && !teamNameById.has(rosterTeamId)) return false
      if (!showAssigned && rosterTeamId) return false
      return true
    })
  }, [pool, seasonId, showArchived, showAssigned, rosterTeamByPlayerId, teamNameById])

  const assignedCount = useMemo(
    () =>
      seasonId
        ? pool.filter((player) => {
            const rosterTeamId = rosterTeamByPlayerId.get(player.id)
            return Boolean(rosterTeamId && teamNameById.has(rosterTeamId))
          }).length
        : 0,
    [pool, rosterTeamByPlayerId, seasonId, teamNameById],
  )

  return (
    <section className="age-group-pool-panel mt-6 space-y-4 rounded-2xl border-2 border-border bg-card p-4">
      <div className="flex items-center gap-2">
        <Users className="size-5 text-athletic" strokeWidth={2.5} />
        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-foreground">
          Age-Group Player Pool
        </h2>
      </div>
      <p className="text-xs font-semibold text-muted-foreground">
        Use this when forming teams: by default only unassigned players for the active season are
        listed. Archive players who leave so they stay out of selectors while match history remains.
      </p>

      {!seasonId ? (
        <p className="rounded-xl border-2 border-athletic/40 bg-athletic/10 px-3 py-2 text-xs font-bold text-foreground">
          Activate a season above before assigning pool players to teams. The unassigned list stays
          empty until then so assigned players aren&apos;t mistaken for free agents.
        </p>
      ) : null}

      <label className="block space-y-1.5">
        <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Age group
        </span>
        <select
          value={ageGroup}
          onChange={(event) => {
            if (isAgeGroup(event.target.value)) setAgeGroup(event.target.value)
          }}
          className="min-h-12 w-full touch-manipulation rounded-xl border-2 border-border bg-background px-3 text-sm font-bold text-foreground"
        >
          {ageGroupsForVenue(venue).map((group) => (
            <option key={group} value={group}>
              {ageGroupLabel(group)}
            </option>
          ))}
        </select>
      </label>

      <form
        className="grid gap-2 sm:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (!firstName.trim()) {
            onToast('First name is required')
            return
          }
          if (!lastName.trim()) {
            onToast('Last name is required')
            return
          }
          const parsedJersey = parseJerseyNumber(jersey)
          if (!parsedJersey.ok) {
            onToast(parsedJersey.error)
            return
          }
          setBusy(true)
          void onCreatePoolPlayer({
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            jersey: parsedJersey.value,
            ageGroup: birthYear,
          })
            .then(() => {
              setFirstName('')
              setLastName('')
              setJersey('')
              onToast('Pool player created')
              return refresh()
            })
            .catch((err) => onToast(err instanceof Error ? err.message : 'Failed to create player'))
            .finally(() => setBusy(false))
        }}
      >
        <input
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          placeholder="First"
          required
          className="min-h-11 rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold"
        />
        <input
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
          placeholder="Last"
          required
          className="min-h-11 rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold"
        />
        <input
          value={jersey}
          onChange={(e) => setJersey(e.target.value)}
          placeholder="#"
          {...JERSEY_INPUT_PROPS}
          className="min-h-11 rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold"
        />
        <button
          type="submit"
          disabled={busy}
          className="min-h-11 rounded-xl border-2 border-neon bg-neon px-3 text-xs font-bold uppercase tracking-wide text-neon-foreground disabled:opacity-50"
        >
          Add to Pool
        </button>
        {birthYears.length > 1 ? (
          <label className="block space-y-1.5 sm:col-span-4">
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Birth-year group
            </span>
            <select
              value={birthYear}
              onChange={(event) => {
                const next = event.target.value
                if (birthYears.includes(next as PlayerAgeGroup)) {
                  setBirthYear(next as PlayerAgeGroup)
                }
              }}
              className="min-h-11 w-full touch-manipulation rounded-xl border-2 border-border bg-background px-3 text-sm font-bold text-foreground"
            >
              {birthYears.map((year) => (
                <option key={year} value={year}>
                  {year}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </form>

      <SprocketRosterCsvImport
        enabled
        contextLabel={`the ${ageGroupLabel(ageGroup)} pool`}
        onAddPlayer={async (input) => {
          await onCreatePoolPlayer({
            firstName: input.firstName,
            lastName: input.lastName,
            jersey: input.jersey,
            ageGroup: birthYear,
            primaryPosition: input.primaryPosition,
            secondaryPosition: input.secondaryPosition,
          })
        }}
        onToast={(message) => {
          onToast(message)
          void refresh()
        }}
      />

      <label className="block space-y-1.5">
        <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Assign selected players to team (active season)
        </span>
        <select
          value={assignTeamId}
          onChange={(e) => setAssignTeamId(e.target.value)}
          className="min-h-11 w-full rounded-xl border-2 border-border bg-background px-3 text-sm font-bold"
        >
          <option value="">Select team</option>
          {(matchingTeams.length > 0 ? matchingTeams : activeTeams).map((team) => (
            <option key={team.id} value={team.id}>
              {formatTeamDisplayName(team.name, team.ageGroup)}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <label className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
          <input
            type="checkbox"
            className="size-4 accent-athletic"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Show archived players
        </label>
        <label className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
          <input
            type="checkbox"
            className="size-4 accent-athletic"
            checked={showAssigned}
            onChange={(e) => setShowAssigned(e.target.checked)}
          />
          Show players already on a team
          {assignedCount > 0 ? ` (${assignedCount})` : ''}
        </label>
      </div>

      <ul className="max-h-64 space-y-2 overflow-y-auto">
        {loading ? (
          <li className="text-sm font-semibold text-muted-foreground">Loading…</li>
        ) : !seasonId ? (
          <li className="text-sm font-semibold text-muted-foreground">
            Activate a season to see who still needs a team.
          </li>
        ) : visiblePool.length === 0 ? (
          <li className="text-sm font-semibold text-muted-foreground">
            {!showAssigned && assignedCount > 0
              ? 'Everyone in this age group is already on a team roster. Turn on “Show players already on a team” to review them.'
              : pool.length === 0
                ? 'No players in this pool yet.'
                : 'No unassigned players in this age group.'}
          </li>
        ) : (
          visiblePool.map((player) => {
            const archived = !player.active_status
            const rosterTeamId = rosterTeamByPlayerId.get(player.id)
            const rosterTeamName = rosterTeamId
              ? teamNameById.get(rosterTeamId) ?? 'a team'
              : null
            return (
              <li
                key={player.id}
                className={cn(
                  'flex items-center gap-2 rounded-xl border-2 px-3 py-2',
                  archived
                    ? 'border-dashed border-border bg-background/60 opacity-80'
                    : 'border-border bg-background',
                )}
              >
                <span className="w-8 text-center font-display text-sm font-black tabular-nums">
                  {player.jersey ?? '—'}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-bold">
                  {formatPlayerFullName(player.first_name, player.last_name)}
                  {archived ? ' (archived)' : ''}
                  {rosterTeamName ? (
                    <span className="mt-0.5 block truncate text-[10px] font-bold uppercase tracking-wide text-athletic">
                      On {rosterTeamName}
                    </span>
                  ) : null}
                </span>
                {!archived && !rosterTeamId ? (
                  <button
                    type="button"
                    disabled={!seasonId || !assignTeamId || busy}
                    onClick={() => {
                      if (!seasonId || !assignTeamId) return
                      setBusy(true)
                      void onAssignToTeam({
                        seasonId,
                        teamId: assignTeamId,
                        playerId: player.id,
                        primaryJerseyNumber: player.jersey,
                      })
                        .then(() => {
                          onToast('Assigned to season roster')
                          return refresh()
                        })
                        .catch((err) =>
                          onToast(err instanceof Error ? err.message : 'Failed to assign'),
                        )
                        .finally(() => setBusy(false))
                    }}
                    className="min-h-10 shrink-0 rounded-lg border-2 border-border bg-card px-2 text-[11px] font-bold uppercase tracking-wide disabled:opacity-40"
                  >
                    Assign
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true)
                    void onSetPlayerActive(player.id, archived)
                      .then(() => {
                        onToast(archived ? 'Player restored' : 'Player archived')
                        return refresh()
                      })
                      .catch((err) =>
                        onToast(err instanceof Error ? err.message : 'Failed to update player'),
                      )
                      .finally(() => setBusy(false))
                  }}
                  className="flex size-10 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-card text-foreground disabled:opacity-40"
                  aria-label={archived ? 'Restore player' : 'Archive player'}
                >
                  <Archive className="size-4" strokeWidth={2.5} />
                </button>
              </li>
            )
          })
        )}
      </ul>
    </section>
  )
}
