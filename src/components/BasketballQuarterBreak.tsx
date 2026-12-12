import { BASKETBALL_ON_COURT } from '@/lib/sport'
import type { MatchPlayer } from '@/types/match'

function label(player: MatchPlayer): string {
  const name = `${player.firstName} ${player.lastName}`.trim() || 'Player'
  return player.number != null ? `${player.number} ${name}` : name
}

type BasketballQuarterBreakProps = {
  title: string
  teamName: string
  opponent: string
  homeScore: number
  awayScore: number
  players: MatchPlayer[]
  starters: Record<string, boolean>
  onToggleStarter: (playerId: string, starts: boolean) => void
  startLabel: string
  canStart: boolean
  onStart: () => void
  onHome: () => void
}

export function BasketballQuarterBreak({
  title,
  teamName,
  opponent,
  homeScore,
  awayScore,
  players,
  starters,
  onToggleStarter,
  startLabel,
  canStart,
  onStart,
  onHome,
}: BasketballQuarterBreakProps) {
  const attending = players.filter((player) => player.attending && !player.isSentOff)
  const selected = attending.filter((player) => starters[player.id]).length
  const required = Math.min(BASKETBALL_ON_COURT, attending.length)

  const toggle = (playerId: string) => {
    const on = Boolean(starters[playerId])
    if (!on && selected >= BASKETBALL_ON_COURT) return
    onToggleStarter(playerId, !on)
  }

  return (
    <main className="min-h-dvh bg-background px-4 py-6">
      <div className="mx-auto max-w-lg space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-black uppercase">{title}</h1>
            <p className="text-sm text-muted-foreground">
              {teamName} {homeScore}–{awayScore} {opponent}
            </p>
          </div>
          <button
            type="button"
            onClick={onHome}
            className="text-xs font-bold uppercase tracking-widest text-muted-foreground"
          >
            Home
          </button>
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
          Next five · {selected}/{BASKETBALL_ON_COURT}
        </p>
        <ul className="space-y-2">
          {attending.map((player) => {
            const on = Boolean(starters[player.id])
            return (
              <li key={player.id}>
                <button
                  type="button"
                  onClick={() => toggle(player.id)}
                  className={`min-h-12 w-full rounded-xl border-2 px-3 text-left text-sm font-bold ${
                    on ? 'border-neon bg-neon/15' : 'border-border bg-card'
                  }`}
                >
                  {on ? 'In · ' : ''}
                  {label(player)}
                </button>
              </li>
            )
          })}
        </ul>
        <button
          type="button"
          disabled={!canStart || selected === 0 || selected !== required}
          onClick={onStart}
          className="min-h-14 w-full rounded-2xl bg-neon text-lg font-black uppercase tracking-wide text-neon-foreground disabled:opacity-50"
        >
          {startLabel}
        </button>
      </div>
    </main>
  )
}
