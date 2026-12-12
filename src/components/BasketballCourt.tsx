import type { MatchPlayer } from '@/types/match'
import { BASKETBALL_ON_COURT } from '@/lib/sport'

function playerLabel(player: MatchPlayer): string {
  const name = `${player.firstName} ${player.lastName}`.trim() || 'Player'
  return player.number != null ? `${player.number} ${name}` : name
}

type BasketballCourtProps = {
  players: MatchPlayer[]
  selectedId: string | null
  onSelect: (playerId: string) => void
  foulCounts?: Record<string, number>
}

export function BasketballCourt({
  players,
  selectedId,
  onSelect,
  foulCounts = {},
}: BasketballCourtProps) {
  const onCourt = players.filter((player) => player.attending && player.isOnField && !player.isSentOff)
  const bench = players.filter((player) => player.attending && !player.isOnField && !player.isSentOff)
  const fouledOut = players.filter((player) => player.attending && player.isSentOff)
  const emptySlots = Math.max(0, BASKETBALL_ON_COURT - onCourt.length)

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border-2 border-orange-500/40 bg-gradient-to-b from-orange-950/80 to-amber-950/40 p-3">
        <p className="mb-2 text-center text-[10px] font-bold uppercase tracking-widest text-orange-200/80">
          On the court · {onCourt.length}/{BASKETBALL_ON_COURT}
        </p>
        <div className="grid grid-cols-5 gap-1.5">
          {onCourt.map((player) => {
            const fouls = foulCounts[player.id] ?? 0
            const selected = selectedId === player.id
            return (
              <button
                key={player.id}
                type="button"
                onClick={() => onSelect(player.id)}
                className={`flex min-h-24 touch-manipulation flex-col items-center justify-center rounded-xl border-2 px-1 py-2 text-center ${
                  selected
                    ? 'border-neon bg-neon/20 text-foreground'
                    : 'border-white/20 bg-black/30 text-white'
                }`}
              >
                <span className="text-[10px] font-bold uppercase tracking-wide text-orange-200">
                  {player.matchPosition || 'Court'}
                </span>
                <span className="mt-1 line-clamp-2 text-xs font-black leading-tight">
                  {playerLabel(player)}
                </span>
                <span className="mt-1 text-[10px] font-bold tabular-nums text-orange-100">
                  {fouls} foul{fouls === 1 ? '' : 's'}
                </span>
              </button>
            )
          })}
          {Array.from({ length: emptySlots }, (_, index) => (
            <div
              key={`empty-${index}`}
              className="flex min-h-24 items-center justify-center rounded-xl border-2 border-dashed border-white/20 text-[10px] font-bold uppercase tracking-wide text-white/40"
            >
              Open
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
          Bench
        </p>
        {bench.length === 0 ? (
          <p className="text-sm text-muted-foreground">No one on the bench.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {bench.map((player) => (
              <button
                key={player.id}
                type="button"
                onClick={() => onSelect(player.id)}
                className={`min-h-11 touch-manipulation rounded-xl border-2 px-3 py-2 text-left text-sm font-bold ${
                  selectedId === player.id
                    ? 'border-neon bg-neon/15 text-foreground'
                    : 'border-border bg-card text-foreground'
                }`}
              >
                {playerLabel(player)}
              </button>
            ))}
          </div>
        )}
      </div>

      {fouledOut.length > 0 ? (
        <p className="text-xs font-semibold text-danger">
          Fouled out: {fouledOut.map((player) => playerLabel(player)).join(', ')}
        </p>
      ) : null}
    </div>
  )
}
