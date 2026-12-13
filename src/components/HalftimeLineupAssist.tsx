export type HalftimeAssistChip = {
  id: string
  name: string
  minutesLabel: string
  didNotStart: boolean
  inGoal: boolean
}

type HalftimeLineupAssistProps = {
  bringOn: HalftimeAssistChip[]
  comeOff: HalftimeAssistChip[]
  unchanged: boolean
  keeperStays: boolean
  canApply: boolean
  onApply: () => void
}

function PlayerChip({ player }: { player: HalftimeAssistChip }) {
  return (
    <li className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-sm font-bold text-foreground">
      <span className="truncate">{player.name}</span>
      <span className="tabular-nums text-muted-foreground">{player.minutesLabel}</span>
      {player.didNotStart ? (
        <span className="rounded bg-amber-400 px-1 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-900">
          Didn&apos;t start
        </span>
      ) : null}
      {player.inGoal ? (
        <span className="rounded bg-slate-900 px-1 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-300">
          In goal
        </span>
      ) : null}
    </li>
  )
}

function NameList({
  label,
  players,
}: {
  label: string
  players: HalftimeAssistChip[]
}) {
  if (players.length === 0) return null
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">{label}</p>
      <ul className="flex flex-wrap gap-1.5">
        {players.map((player) => (
          <PlayerChip key={player.id} player={player} />
        ))}
      </ul>
    </div>
  )
}

export function HalftimeLineupAssist({
  bringOn,
  comeOff,
  unchanged,
  keeperStays,
  canApply,
  onApply,
}: HalftimeLineupAssistProps) {
  return (
    <section
      aria-label="Next lineup suggestion"
      className="rounded-xl border-2 border-neon/40 bg-neon/10 p-3"
    >
      <h3 className="font-display text-sm font-black uppercase tracking-wide text-foreground">
        Next on
      </h3>
      <p className="mt-1 text-xs font-semibold leading-snug text-muted-foreground">
        Lowest minutes first. Tied minutes go to players who didn&apos;t start.
        {keeperStays ? ' The keeper stays in.' : ''}
      </p>
      {unchanged ? (
        <p className="mt-2 text-sm font-semibold text-foreground">
          These players already have the least time on the field.
        </p>
      ) : (
        <div className="mt-2 space-y-2">
          <NameList label="Bring on" players={bringOn} />
          <NameList label="Take off" players={comeOff} />
        </div>
      )}
      {canApply ? (
        <button
          type="button"
          onClick={onApply}
          className="mt-3 flex min-h-12 w-full touch-manipulation items-center justify-center rounded-xl bg-neon px-4 text-sm font-black uppercase tracking-wide text-neon-foreground active:scale-[0.98]"
        >
          Use suggestion
        </button>
      ) : null}
    </section>
  )
}
