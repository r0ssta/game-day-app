import { useState } from 'react'
import { ClipboardList } from 'lucide-react'
import { ModalSuspense } from '@/components/Spinner'
import { cn } from '@/lib/utils'
import { lazyWithChunkReload } from '@/lib/lazy-import'
import type { TacticBoardPhase } from '@/lib/tactic-board'
import type { TeamFormat } from '@/lib/team-format'

const TacticBoardSheet = lazyWithChunkReload(() =>
  import('@/components/TacticBoard').then((m) => ({ default: m.TacticBoardSheet })),
)

export function TacticBoardEntry({
  teamId,
  matchId,
  phase,
  format = '9v9',
  compact = false,
  className,
}: {
  teamId: string | null
  matchId: string | null
  phase: TacticBoardPhase
  format?: TeamFormat
  /** Icon button for the phone live-formation row. */
  compact?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={compact ? 'Tactic board' : undefined}
        title={compact ? 'Tactic board' : undefined}
        className={cn(
          compact
            ? 'flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-lg border-2 border-border bg-card text-foreground active:scale-95'
            : 'flex min-h-12 w-full touch-manipulation items-center justify-center rounded-xl border-2 border-border bg-card px-4 py-3 text-sm font-bold uppercase tracking-wide text-foreground active:scale-[0.98]',
          className,
        )}
      >
        {compact ? <ClipboardList className="size-5" strokeWidth={2.5} /> : 'Tactic Board'}
      </button>
      {open ? (
        <ModalSuspense>
          <TacticBoardSheet
            teamId={teamId}
            matchId={matchId}
            phase={phase}
            format={format}
            onClose={() => setOpen(false)}
          />
        </ModalSuspense>
      ) : null}
    </>
  )
}
