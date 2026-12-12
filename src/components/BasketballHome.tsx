import { useEffect, useState, type FormEvent } from 'react'
import { Play } from 'lucide-react'
import { ScreenHeader } from '@/components/AppNavigation'
import { BasketballSeasonReport } from '@/components/reporting/BasketballSeasonReport'
import { APP_CONTAINER, APP_SHELL } from '@/lib/layout'
import {
  emptySeasonReportData,
  loadSeasonReport,
  type SeasonReportData,
} from '@/lib/season-reporting'
import type { RosterPlayer } from '@/types/match'

type BasketballTeamOption = { id: string; name: string }

type BasketballHomeProps = {
  teams: BasketballTeamOption[]
  activeTeamId: string | null
  roster: RosterPlayer[]
  rosterLoading: boolean
  hasLiveMatch: boolean
  onSelectTeam: (teamId: string) => void
  onCreateTeam: (name: string) => Promise<void>
  onAddPlayer: (input: { firstName: string; lastName: string; jersey: number }) => Promise<void>
  onRemovePlayer: (playerId: string) => Promise<void>
  onStartGame: () => void
  onResumeMatch: () => void
  onOpenMatchRecap: (matchId: string) => void
  onBack: () => void
  onToast: (message: string) => void
}

export function BasketballHome({
  teams,
  activeTeamId,
  roster,
  rosterLoading,
  hasLiveMatch,
  onSelectTeam,
  onCreateTeam,
  onAddPlayer,
  onRemovePlayer,
  onStartGame,
  onResumeMatch,
  onOpenMatchRecap,
  onBack,
  onToast,
}: BasketballHomeProps) {
  const [teamName, setTeamName] = useState('')
  const [creating, setCreating] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [jersey, setJersey] = useState('')
  const [adding, setAdding] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [showSeason, setShowSeason] = useState(false)
  const [seasonLoading, setSeasonLoading] = useState(false)
  const [seasonData, setSeasonData] = useState<SeasonReportData>(emptySeasonReportData())

  const selected = teams.find((team) => team.id === activeTeamId) ?? null

  useEffect(() => {
    setShowSeason(false)
  }, [activeTeamId])

  const selectedId = selected?.id ?? null

  useEffect(() => {
    if (!showSeason || !selectedId) return
    let cancelled = false
    setSeasonLoading(true)
    void loadSeasonReport(selectedId, roster)
      .then((data) => {
        if (!cancelled) setSeasonData(data)
      })
      .catch((err) => {
        if (!cancelled) {
          onToast(err instanceof Error ? err.message : 'Failed to load season')
        }
      })
      .finally(() => {
        if (!cancelled) setSeasonLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [showSeason, selectedId, roster, onToast])

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault()
    const name = teamName.trim()
    if (!name) {
      onToast('Name the team')
      return
    }
    setCreating(true)
    try {
      await onCreateTeam(name)
      setTeamName('')
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to create team')
    } finally {
      setCreating(false)
    }
  }

  const handleAdd = async (event: FormEvent) => {
    event.preventDefault()
    const first = firstName.trim()
    const last = lastName.trim()
    const number = Number(jersey)
    if (!first || !last) {
      onToast('First and last name are required')
      return
    }
    if (!Number.isInteger(number)) {
      onToast('Enter a jersey number')
      return
    }
    setAdding(true)
    try {
      await onAddPlayer({ firstName: first, lastName: last, jersey: number })
      setFirstName('')
      setLastName('')
      setJersey('')
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to add player')
    } finally {
      setAdding(false)
    }
  }

  return (
    <main className={`${APP_SHELL} pb-10`}>
      <div className={`${APP_CONTAINER} space-y-5 pt-6`}>
        <ScreenHeader
          title="Basketball"
          subtitle="One team at a time. Name it, add players, start the court."
          onHome={onBack}
        />

        {hasLiveMatch ? (
          <button
            type="button"
            onClick={onResumeMatch}
            className="flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-neon px-4 text-sm font-black uppercase tracking-wide text-neon-foreground"
          >
            <Play className="size-4" aria-hidden />
            Resume game
          </button>
        ) : null}

        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Teams
          </h2>
          {teams.length === 0 ? (
            <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
              No basketball teams yet.
            </p>
          ) : (
            <ul className="space-y-2">
              {teams.map((team) => {
                const active = team.id === activeTeamId
                return (
                  <li key={team.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTeam(team.id)}
                      className={`min-h-12 w-full touch-manipulation rounded-xl border-2 px-4 text-left text-sm font-bold ${
                        active
                          ? 'border-neon bg-neon/15 text-foreground'
                          : 'border-border bg-card text-foreground'
                      }`}
                    >
                      {team.name}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <form onSubmit={(event) => void handleCreate(event)} className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Create a team
          </h2>
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="block min-w-0 flex-1">
              <span className="sr-only">Team name</span>
              <input
                value={teamName}
                onChange={(event) => setTeamName(event.target.value)}
                placeholder="Team name"
                className="min-h-12 w-full touch-manipulation rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold text-foreground"
              />
            </label>
            <button
              type="submit"
              disabled={creating}
              className="min-h-12 shrink-0 touch-manipulation rounded-xl border-2 border-neon bg-neon px-4 text-sm font-bold uppercase tracking-wide text-neon-foreground disabled:opacity-50"
            >
              {creating ? 'Creating…' : 'Create team'}
            </button>
          </div>
        </form>

        {selected ? (
          <section className="space-y-4 rounded-2xl border-2 border-border bg-card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold uppercase tracking-wide">
                {selected.name}
              </h2>
              <button
                type="button"
                onClick={() => setShowSeason((open) => !open)}
                className="min-h-11 touch-manipulation rounded-xl border-2 border-border px-3 text-xs font-bold uppercase tracking-wide"
              >
                {showSeason ? 'Roster' : 'Season'}
              </button>
            </div>

            {showSeason ? (
              seasonLoading ? (
                <p className="text-sm font-semibold text-muted-foreground">Loading season…</p>
              ) : (
                <BasketballSeasonReport
                  teamName={selected.name}
                  data={seasonData}
                  roster={roster}
                  onOpenMatchRecap={onOpenMatchRecap}
                />
              )
            ) : (
              <>
                {rosterLoading ? (
                  <p className="text-sm font-semibold text-muted-foreground">Loading players…</p>
                ) : roster.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No players yet. Add a name and number.</p>
                ) : (
                  <ul className="divide-y divide-border">
                    {roster.map((player) => (
                      <li key={player.id} className="flex items-center gap-3 py-2">
                        <span className="w-8 text-center font-display text-lg font-bold tabular-nums">
                          {player.number ?? '—'}
                        </span>
                        <span className="min-w-0 flex-1 text-sm font-bold">
                          {player.firstName} {player.lastName}
                        </span>
                        <button
                          type="button"
                          disabled={removingId === player.id}
                          onClick={() => {
                            setRemovingId(player.id)
                            void onRemovePlayer(player.id)
                              .catch((err) => {
                                onToast(err instanceof Error ? err.message : 'Failed to remove player')
                              })
                              .finally(() => setRemovingId(null))
                          }}
                          className="min-h-11 touch-manipulation rounded-lg px-2 text-xs font-bold uppercase tracking-wide text-muted-foreground"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <form onSubmit={(event) => void handleAdd(event)} className="grid gap-2 sm:grid-cols-[1fr_1fr_5rem_auto]">
                  <label className="block">
                    <span className="sr-only">First name</span>
                    <input
                      value={firstName}
                      onChange={(event) => setFirstName(event.target.value)}
                      placeholder="First name"
                      className="min-h-12 w-full touch-manipulation rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="sr-only">Last name</span>
                    <input
                      value={lastName}
                      onChange={(event) => setLastName(event.target.value)}
                      placeholder="Last name"
                      className="min-h-12 w-full touch-manipulation rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold"
                    />
                  </label>
                  <label className="block">
                    <span className="sr-only">Number</span>
                    <input
                      inputMode="numeric"
                      value={jersey}
                      onChange={(event) => setJersey(event.target.value)}
                      placeholder="#"
                      className="min-h-12 w-full touch-manipulation rounded-xl border-2 border-border bg-background px-3 text-center text-sm font-bold tabular-nums"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={adding}
                    className="min-h-12 touch-manipulation rounded-xl border-2 border-border bg-background px-3 text-xs font-bold uppercase tracking-wide disabled:opacity-50"
                  >
                    {adding ? 'Adding…' : 'Add player'}
                  </button>
                </form>

                <button
                  type="button"
                  onClick={onStartGame}
                  disabled={hasLiveMatch || roster.length === 0}
                  className="flex min-h-12 w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-neon px-4 text-sm font-black uppercase tracking-wide text-neon-foreground disabled:opacity-40"
                >
                  <Play className="size-4" aria-hidden />
                  Start game
                </button>
              </>
            )}
          </section>
        ) : null}
      </div>
    </main>
  )
}
