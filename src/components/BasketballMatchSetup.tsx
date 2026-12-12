import { useMemo, useState } from 'react'
import { APP_CONTAINER, APP_SHELL } from '@/lib/layout'
import { BASKETBALL_ON_COURT, BASKETBALL_STARTER_SLOTS } from '@/lib/sport'
import type { RosterPlayer } from '@/types/match'
import type { LocationType } from '@/lib/match-location'

function rosterLabel(player: RosterPlayer): string {
  const name = `${player.firstName} ${player.lastName}`.trim() || 'Player'
  return player.number != null ? `${player.number} ${name}` : name
}

type BasketballMatchSetupProps = {
  roster: RosterPlayer[]
  opponent: string
  onOpponentChange: (value: string) => void
  matchDate: string
  onMatchDateChange: (value: string) => void
  matchTime: string
  onMatchTimeChange: (value: string) => void
  locationType: LocationType
  onLocationTypeChange: (value: LocationType) => void
  quarterMinutes: number
  onQuarterMinutesChange: (minutes: number) => void
  isTest: boolean
  onIsTestChange: (value: boolean) => void
  busy: boolean
  onStart: (input: {
    attending: RosterPlayer[]
    absent: RosterPlayer[]
    starterIds: string[]
    positions: Record<string, string>
  }) => Promise<void>
  onBack: () => void
}

export function BasketballMatchSetup({
  roster,
  opponent,
  onOpponentChange,
  matchDate,
  onMatchDateChange,
  matchTime,
  onMatchTimeChange,
  locationType,
  onLocationTypeChange,
  quarterMinutes,
  onQuarterMinutesChange,
  isTest,
  onIsTestChange,
  busy,
  onStart,
  onBack,
}: BasketballMatchSetupProps) {
  const [outIds, setOutIds] = useState<Record<string, boolean>>({})
  const [starterIds, setStarterIds] = useState<string[]>([])

  const available = useMemo(
    () => roster.filter((player) => !outIds[player.id]),
    [outIds, roster],
  )

  const toggleStarter = (playerId: string) => {
    setStarterIds((current) => {
      if (current.includes(playerId)) return current.filter((id) => id !== playerId)
      if (current.length >= BASKETBALL_ON_COURT) return current
      return [...current, playerId]
    })
  }

  const start = () => {
    if (starterIds.length !== BASKETBALL_ON_COURT || !opponent.trim()) return
    const positions: Record<string, string> = {}
    starterIds.forEach((id, index) => {
      positions[id] = BASKETBALL_STARTER_SLOTS[index] ?? 'Guard'
    })
    const attending = roster.filter((player) => !outIds[player.id])
    const absent = roster.filter((player) => outIds[player.id])
    void onStart({ attending, absent, starterIds, positions })
  }

  return (
    <main className={APP_SHELL}>
      <div className={`${APP_CONTAINER} space-y-5 py-6`}>
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-black uppercase tracking-wide">
              Basketball setup
            </h1>
            <p className="text-sm text-muted-foreground">
              Four quarters · five on the court
            </p>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="min-h-11 rounded-xl border-2 border-border px-3 text-xs font-bold uppercase tracking-wide"
          >
            Back
          </button>
        </div>

        <label className="block space-y-1.5">
          <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Opponent
          </span>
          <input
            value={opponent}
            onChange={(event) => onOpponentChange(event.target.value)}
            className="min-h-12 w-full rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold"
            placeholder="Opponent"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Date
            </span>
            <input
              type="date"
              value={matchDate}
              onChange={(event) => onMatchDateChange(event.target.value)}
              className="min-h-12 w-full rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold"
            />
          </label>
          <label className="space-y-1.5">
            <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Time
            </span>
            <input
              type="time"
              value={matchTime}
              onChange={(event) => onMatchTimeChange(event.target.value)}
              className="min-h-12 w-full rounded-xl border-2 border-border bg-background px-3 text-sm font-semibold"
            />
          </label>
        </div>

        <div className="flex gap-2">
          {(['home', 'away'] as const).map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onLocationTypeChange(option)}
              className={`min-h-11 flex-1 rounded-xl border-2 text-xs font-bold uppercase tracking-wide ${
                locationType === option ? 'border-neon bg-neon/15' : 'border-border'
              }`}
            >
              {option}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between rounded-xl border-2 border-border px-3 py-2">
          <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Quarter length
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onQuarterMinutesChange(Math.max(4, quarterMinutes - 1))}
              className="size-11 rounded-xl border-2 border-border text-lg font-black"
            >
              −
            </button>
            <span className="w-16 text-center font-display text-xl font-black tabular-nums">
              {quarterMinutes}m
            </span>
            <button
              type="button"
              onClick={() => onQuarterMinutesChange(Math.min(15, quarterMinutes + 1))}
              className="size-11 rounded-xl border-2 border-border text-lg font-black"
            >
              +
            </button>
          </div>
        </div>

        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={isTest}
            onChange={(event) => onIsTestChange(event.target.checked)}
          />
          Test game — hide it from parents
        </label>

        <section className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
            Starters {starterIds.length}/{BASKETBALL_ON_COURT}
          </h2>
          <ul className="space-y-2">
            {available.map((player) => {
              const slot = starterIds.indexOf(player.id)
              const starting = slot >= 0
              return (
                <li key={player.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleStarter(player.id)}
                    className={`min-h-12 flex-1 rounded-xl border-2 px-3 text-left text-sm font-bold ${
                      starting ? 'border-neon bg-neon/15' : 'border-border bg-card'
                    }`}
                  >
                    {starting ? `${BASKETBALL_STARTER_SLOTS[slot]} · ` : ''}
                    {rosterLabel(player)}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOutIds((current) => ({ ...current, [player.id]: true }))
                      setStarterIds((current) => current.filter((id) => id !== player.id))
                    }}
                    className="min-h-12 rounded-xl border-2 border-border px-3 text-[10px] font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    Out
                  </button>
                </li>
              )
            })}
          </ul>
          {Object.keys(outIds).length > 0 ? (
            <div className="space-y-2 pt-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                Out
              </p>
              {roster
                .filter((player) => outIds[player.id])
                .map((player) => (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() =>
                      setOutIds((current) => {
                        const next = { ...current }
                        delete next[player.id]
                        return next
                      })
                    }
                    className="min-h-11 w-full rounded-xl border border-dashed border-border px-3 text-left text-sm text-muted-foreground"
                  >
                    Bring in {rosterLabel(player)}
                  </button>
                ))}
            </div>
          ) : null}
        </section>

        <button
          type="button"
          disabled={busy || starterIds.length !== BASKETBALL_ON_COURT || !opponent.trim()}
          onClick={start}
          className="min-h-14 w-full rounded-2xl bg-neon text-lg font-black uppercase tracking-wide text-neon-foreground disabled:opacity-50"
        >
          {busy ? 'Starting…' : 'Start game'}
        </button>
      </div>
    </main>
  )
}
