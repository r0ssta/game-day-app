import { useEffect, useState } from 'react'
import { ScreenHeader } from '@/components/AppNavigation'
import { aggregateBasketballBox } from '@/lib/basketball'
import { APP_CONTAINER, APP_SHELL } from '@/lib/layout'
import { apiFinalizeReview } from '@/lib/match-api'
import { aggregatePlayerRecaps, formatRecapMinutes } from '@/lib/match-recap'
import { fetchMatchEvents } from '@/lib/supabase-api'
import type { MatchPlayer } from '@/types/match'

type RecapRow = {
  id: string
  name: string
  number: number | null
  minutes: string
  points: number
  fouls: number
}

type BasketballGameRecapProps = {
  matchId: string
  teamName: string
  opponent: string
  homeScore: number
  awayScore: number
  halfLengthMinutes: number
  players: MatchPlayer[]
  alreadyFinal: boolean
  onHome: () => void
  onToast: (message: string) => void
}

export function BasketballRecapView({
  teamName,
  opponent,
  homeScore,
  awayScore,
  rows,
  onHome,
  finishing,
}: {
  teamName: string
  opponent: string
  homeScore: number
  awayScore: number
  rows: RecapRow[]
  onHome: () => void
  finishing?: boolean
}) {
  return (
    <main className={`${APP_SHELL} pb-10`}>
      <div className={`${APP_CONTAINER} space-y-5 pt-6`}>
        <ScreenHeader title="Recap" subtitle={`${teamName} vs ${opponent}`} onHome={onHome} />
        <p className="text-center font-display text-4xl font-bold tabular-nums">
          {homeScore}–{awayScore}
        </p>
        <p className="text-center text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Points, fouls, and minutes
        </p>
        {rows.length === 0 ? (
          <p className="rounded-xl border border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
            No player lines for this game.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center gap-3 px-3 py-3">
                <span className="w-8 text-center font-display text-lg font-bold tabular-nums">
                  {row.number ?? '—'}
                </span>
                <span className="min-w-0 flex-1 text-sm font-bold">{row.name}</span>
                <span className="text-right text-xs font-semibold text-muted-foreground">
                  {row.points} pts · {row.fouls} fouls · {row.minutes}
                </span>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          disabled={finishing}
          onClick={onHome}
          className="min-h-12 w-full touch-manipulation rounded-xl bg-neon px-4 text-sm font-black uppercase tracking-wide text-neon-foreground disabled:opacity-50"
        >
          {finishing ? 'Saving…' : 'Done'}
        </button>
      </div>
    </main>
  )
}

export function BasketballGameRecap({
  matchId,
  teamName,
  opponent,
  homeScore,
  awayScore,
  halfLengthMinutes,
  players,
  alreadyFinal,
  onHome,
  onToast,
}: BasketballGameRecapProps) {
  const [rows, setRows] = useState<RecapRow[]>([])
  const [loading, setLoading] = useState(true)
  const [finishing, setFinishing] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void fetchMatchEvents(matchId)
      .then((events) => {
        if (cancelled) return
        const box = aggregateBasketballBox(events)
        const minutes = aggregatePlayerRecaps(
          events,
          halfLengthMinutes * 60,
          new Map(players.map((player) => [player.id, player])),
        )
        const next = players
          .filter((player) => player.attending)
          .map((player) => {
            const line = box.get(player.id)
            const played = minutes.get(player.id)
            return {
              id: player.id,
              name: `${player.firstName} ${player.lastName}`.trim(),
              number: player.number,
              minutes: formatRecapMinutes(played?.totalSeconds ?? 0),
              points: line?.points ?? 0,
              fouls: line?.fouls ?? 0,
            }
          })
          .sort((a, b) => b.points - a.points || (a.number ?? 999) - (b.number ?? 999))
        setRows(next)
      })
      .catch((err) => {
        if (!cancelled) onToast(err instanceof Error ? err.message : 'Failed to load recap')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [matchId, halfLengthMinutes, players, onToast])

  const handleDone = async () => {
    if (alreadyFinal) {
      onHome()
      return
    }
    setFinishing(true)
    try {
      const result = await apiFinalizeReview(
        { matchId },
        { teamName, opponent, homeScore, awayScore },
      )
      if (!result.ok) throw new Error(result.error)
      onHome()
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save recap')
      setFinishing(false)
    }
  }

  if (loading) {
    return (
      <main className={`${APP_SHELL} pb-10`}>
        <div className={`${APP_CONTAINER} pt-6`}>
          <p className="py-8 text-center text-sm font-semibold text-muted-foreground">
            Loading recap…
          </p>
        </div>
      </main>
    )
  }

  return (
    <BasketballRecapView
      teamName={teamName}
      opponent={opponent}
      homeScore={homeScore}
      awayScore={awayScore}
      rows={rows}
      finishing={finishing}
      onHome={() => void handleDone()}
    />
  )
}
