import { formatRecapMinutes } from '@/lib/match-recap'
import { formatPlusMinus } from '@/lib/plus-minus'
import type { SeasonReportData } from '@/lib/season-reporting'
import type { RosterPlayer } from '@/types/match'

type BasketballSeasonReportProps = {
  teamName: string
  data: SeasonReportData
  roster: RosterPlayer[]
  onOpenMatchRecap?: (matchId: string) => void
}

export function BasketballSeasonReport({
  teamName,
  data,
  roster,
  onOpenMatchRecap,
}: BasketballSeasonReportProps) {
  const { seasonRecord, playerStats, matches } = data
  const diff = seasonRecord.goalsFor - seasonRecord.goalsAgainst
  const rows = roster
    .map((player) => {
      const stats = playerStats.get(player.id)
      return { player, stats }
    })
    .filter((row) => (row.stats?.matchesPlayed ?? 0) > 0)
    .sort((a, b) => (b.stats?.points ?? 0) - (a.stats?.points ?? 0))

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-base font-bold uppercase tracking-wide">Season</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {teamName || 'Basketball'} · completed games. Points, fouls, and minutes.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Record" value={`${seasonRecord.wins}-${seasonRecord.losses}-${seasonRecord.draws}`} />
        <Stat label="Points for" value={String(seasonRecord.goalsFor)} />
        <Stat label="Points against" value={String(seasonRecord.goalsAgainst)} />
        <Stat label="Point diff" value={diff > 0 ? `+${diff}` : String(diff)} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[28rem] text-left text-sm">
          <thead className="bg-card text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Player</th>
              <th className="px-3 py-2">Min</th>
              <th className="px-3 py-2">Pts</th>
              <th className="px-3 py-2">Fouls</th>
              <th className="px-3 py-2">+/-</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                  No completed games yet.
                </td>
              </tr>
            ) : (
              rows.map(({ player, stats }) => (
                <tr key={player.id} className="border-t border-border">
                  <td className="px-3 py-2 font-bold">
                    {player.number != null ? `${player.number} ` : ''}
                    {player.firstName} {player.lastName}
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    {formatRecapMinutes(stats?.totalMinutes ?? 0)}
                  </td>
                  <td className="px-3 py-2 tabular-nums">{stats?.points ?? 0}</td>
                  <td className="px-3 py-2 tabular-nums">{stats?.fouls ?? 0}</td>
                  <td className="px-3 py-2 tabular-nums">
                    {formatPlusMinus(stats?.plusMinus ?? 0)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {matches.length > 0 ? (
        <ul className="space-y-2">
          {matches.map((match) => (
            <li key={match.id}>
              <button
                type="button"
                onClick={() => onOpenMatchRecap?.(match.id)}
                className="flex min-h-12 w-full items-center justify-between rounded-xl border border-border bg-card px-3 text-left text-sm font-bold"
              >
                <span>{match.opponent || 'Opponent'}</span>
                <span className="tabular-nums">
                  {match.home_score}–{match.away_score}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-black tabular-nums">{value}</p>
    </div>
  )
}
