import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react'
import { Users, X } from 'lucide-react'
import { FormationPitch } from '@/components/FormationPitch'
import { TacticBoardEntry } from '@/components/TacticBoardEntry'
import { LivePlayingTimeLabel } from '@/components/LivePlayingTimeLabel'
import { MarkPlayerOutSheet } from '@/components/MarkPlayerOutSheet'
import { absenceReasonLabel } from '@/lib/match-availability'
import {
  getFormationById,
  getFormationsForFormat,
  reconcileSlotAssignments,
  remapFormationSlotAssignments,
  resolveSlotLabel,
  slotAssignmentsFromMatchPositions,
  type FormationRemapResult,
  type FormationSlot,
} from '@/lib/formations'
import { useLiveBenchEntryCue } from '@/hooks/useLiveSubCue'
import { useTeamFormations } from '@/hooks/useTeamFormations'
import { hasSlotAssignments } from '@/lib/lineup'
import type { TeamFormat } from '@/lib/team-format'
import {
  buildSidelineNameMap,
  formatPlayerLabel,
  getSidelineName,
} from '@/lib/player-names'
import { cn } from '@/lib/utils'
import {
  LIVE_PITCH_BENCH_LAYOUT,
  LIVE_PITCH_BENCH_SIDEBAR,
  LIVE_PITCH_FRAME,
} from '@/lib/layout'
import type { AbsenceReason, Impact, MatchPlayer } from '@/types/match'

function formatJersey(number: number | null) {
  return number !== null ? String(number) : '—'
}

const IMPACT_RING: Record<Impact, string> = {
  neutral: 'border-border',
  positive: 'border-neon ring-2 ring-neon/50',
  negative: 'border-danger ring-2 ring-danger/50',
}

export type PositionReassignUpdate = {
  playerId: string
  position: string
  previousPosition?: string
}

type LiveTacticalPitchProps = {
  players: MatchPlayer[]
  /** Half length in minutes — used for the long-stint sub cue. */
  halfLengthMinutes: number
  maxFieldPlayers: number
  periodKey: string
  formationId: string
  onFormationSwitch: (formationId: string, remap: FormationRemapResult) => void
  onSwap: (benchId: string, fieldId: string, tacticalPosition: string) => void
  onSubIn: (benchId: string, tacticalPosition: string) => void
  onSubOut: (fieldId: string) => void
  onReassignPosition: (updates: PositionReassignUpdate[]) => void
  /** Put an out player on the bench. */
  onBringIn?: (playerId: string) => void
  /** Mark a benched player out of the match. */
  onMarkOut?: (playerId: string, reason: AbsenceReason | null) => void
  onSetImpact?: (id: string, impact: Impact) => void
  initialSlotAssignments?: Record<string, string | null>
  /** Fired after a coach move; the new map is the source of truth until kickoff. */
  onSlotAssignmentsChange?: (slots: Record<string, string | null>) => void
  /** Ready-to-start: user slot edits beat scheduled hydrates until the clock starts. */
  lineupDraftIsSourceOfTruth?: boolean
  teamFormat?: TeamFormat
  teamId?: string | null
  matchId?: string | null
}

export type LiveTacticalPitchHandle = {
  getSlotAssignments: () => Record<string, string | null>
  getSlotLabelOverrides: () => Record<string, string>
}

type SubSheetState =
  | { mode: 'substitute'; slotId: string; fieldPlayerId: string }
  | { mode: 'insert'; slotId: string }
  | { mode: 'sub-in-for'; benchPlayerId: string }

type BenchSubTarget = {
  slotId: string
  position: string
  fieldPlayerId: string | null
  player: MatchPlayer | null
  displayName: string
}

type FieldSelection = {
  slotId: string
  playerId: string
}

function ImpactToggleGroup({
  impact,
  onSetImpact,
  compact,
}: {
  impact: Impact
  onSetImpact: (impact: Impact) => void
  compact?: boolean
}) {
  const size = compact ? 'size-10 min-h-11 min-w-11 text-[10px]' : 'size-11 text-xs'
  return (
    <div className="flex shrink-0 gap-1" onClick={(e) => e.stopPropagation()}>
      {(['negative', 'neutral', 'positive'] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-label={`${value} impact`}
          onClick={() => onSetImpact(value)}
          className={cn(
            'flex items-center justify-center rounded-md font-bold active:scale-90',
            size,
            impact === value
              ? value === 'positive'
                ? 'bg-neon text-neon-foreground'
                : value === 'negative'
                  ? 'bg-danger text-danger-foreground'
                  : 'bg-muted-foreground/30 text-foreground'
              : 'bg-secondary/80 text-muted-foreground',
          )}
        >
          {value === 'negative' ? '−' : value === 'positive' ? '+' : '='}
        </button>
      ))}
    </div>
  )
}

function BenchPlayerRow({
  player,
  displayName,
  halfLengthMinutes,
  onTap,
  onSetImpact,
  actionLabel,
}: {
  player: MatchPlayer
  displayName: string
  halfLengthMinutes: number
  onTap?: () => void
  onSetImpact?: (impact: Impact) => void
  actionLabel?: string
}) {
  const needsEntryCue = useLiveBenchEntryCue(player, halfLengthMinutes * 60)
  const interactive = Boolean(onTap)
  const rowClass = cn(
    'flex w-full items-center rounded-xl border-2',
    'min-h-11 gap-2 px-2.5 py-1 md:min-h-[52px] md:gap-3 md:px-3 md:py-3',
    needsEntryCue ? 'border-amber-500 bg-amber-300 text-slate-900' : 'border-border bg-card',
    interactive && 'touch-pan-y text-left active:scale-[0.98]',
    interactive && !needsEntryCue && 'active:border-athletic',
  )
  const dueLabel = 'Needs to come on to reach half of this period'

  const body = (
    <>
      <div
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-lg border-2 text-[10px] font-semibold tabular-nums',
          needsEntryCue ? 'bg-amber-100 text-slate-900' : 'bg-secondary text-muted-foreground',
          onSetImpact
            ? IMPACT_RING[player.impact]
            : needsEntryCue
              ? 'border-amber-800/30'
              : 'border-border',
        )}
      >
        {formatJersey(player.number)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <span
            className={cn(
              'truncate text-sm font-bold md:text-base',
              needsEntryCue ? 'text-slate-900' : 'text-foreground',
            )}
          >
            {displayName}
          </span>
          {needsEntryCue ? (
            <span className="shrink-0 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-900">
              Due
            </span>
          ) : null}
          <LivePlayingTimeLabel
            player={player}
            className={cn(
              'shrink-0 text-sm md:text-xl',
              needsEntryCue ? 'text-amber-950' : 'text-blue-400',
            )}
          />
          {actionLabel === 'Swap in' || actionLabel === 'Insert' || actionLabel === 'Sub in' ? (
            <span
              className={cn(
                'shrink-0 text-[10px] font-bold uppercase tracking-wide md:hidden',
                needsEntryCue ? 'text-slate-800' : 'text-athletic',
              )}
            >
              {actionLabel}
            </span>
          ) : null}
        </div>
        {actionLabel ? (
          <span
            className={cn(
              'hidden text-[10px] font-bold uppercase tracking-wide md:inline',
              needsEntryCue ? 'text-slate-800' : 'text-athletic',
            )}
          >
            {actionLabel}
          </span>
        ) : null}
      </div>
      {onSetImpact && (
        <ImpactToggleGroup impact={player.impact} onSetImpact={onSetImpact} compact />
      )}
    </>
  )

  if (!interactive) {
    return (
      <li>
        <div className={rowClass} title={needsEntryCue ? dueLabel : undefined}>
          {body}
        </div>
      </li>
    )
  }

  return (
    <li>
      <button
        type="button"
        onClick={onTap}
        className={rowClass}
        title={needsEntryCue ? dueLabel : undefined}
        aria-label={needsEntryCue ? `${displayName}, ${dueLabel}` : undefined}
      >
        {body}
      </button>
    </li>
  )
}

function SubstituteSheet({
  title,
  benchPlayers,
  sidelineNameMap,
  halfLengthMinutes,
  onPickBench,
  onRemove,
  onClose,
}: {
  title: string
  benchPlayers: MatchPlayer[]
  sidelineNameMap: Map<string, string>
  halfLengthMinutes: number
  onPickBench: (benchPlayerId: string) => void
  onRemove?: () => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-2xl border border-border bg-card shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h3 className="font-display text-lg font-bold uppercase tracking-wide text-foreground">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 items-center justify-center rounded-lg bg-secondary text-foreground active:scale-95"
            aria-label="Close substitute sheet"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
          {onRemove ? (
            <button
              type="button"
              onClick={onRemove}
              className="flex min-h-12 w-full touch-manipulation items-center justify-center rounded-xl border-2 border-danger/40 bg-danger/10 px-4 py-3 text-sm font-bold uppercase tracking-wide text-danger active:scale-[0.98]"
            >
              Remove Player (Leave Slot Empty)
            </button>
          ) : null}

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Bench
              </h4>
              <span className="text-xs font-semibold text-muted-foreground">
                {benchPlayers.length}
              </span>
            </div>
            {benchPlayers.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">No bench players</p>
            ) : (
              <ul className="space-y-2">
                {benchPlayers.map((player) => (
                  <BenchPlayerRow
                    key={player.id}
                    player={player}
                    displayName={getSidelineName(player, sidelineNameMap)}
                    halfLengthMinutes={halfLengthMinutes}
                    onTap={() => onPickBench(player.id)}
                    actionLabel={onRemove ? 'Swap in' : 'Insert'}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function SubInForSheet({
  benchName,
  replacements,
  openSpots,
  onPick,
  onMarkOut,
  onClose,
}: {
  benchName: string
  replacements: BenchSubTarget[]
  openSpots: BenchSubTarget[]
  onPick: (target: BenchSubTarget) => void
  onMarkOut?: () => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Sub in ${benchName}`}
        className="relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-2xl border border-border bg-card shadow-2xl sm:rounded-2xl"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold uppercase tracking-wide text-foreground">
              Sub in
            </h3>
            <p className="truncate text-sm font-semibold text-muted-foreground">{benchName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground active:scale-95"
            aria-label="Close sub in sheet"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4">
          {replacements.length > 0 ? (
            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Who are they replacing?
              </h4>
              <ul className="space-y-2">
                {replacements.map((target) => (
                  <li key={target.slotId}>
                    <button
                      type="button"
                      onClick={() => onPick(target)}
                      aria-label={`Sub in for ${target.position} ${target.displayName}`}
                      className="flex min-h-16 w-full touch-manipulation items-center gap-3 rounded-xl border-2 border-border bg-secondary/40 px-3 py-2 text-left active:scale-[0.98] active:border-athletic"
                    >
                      <span className="flex h-11 min-w-12 shrink-0 items-center justify-center rounded-lg bg-neon/20 px-2 text-sm font-black uppercase tracking-wide text-neon">
                        {target.position}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-base font-bold text-foreground">
                        {target.displayName}
                      </span>
                      {target.player ? (
                        <LivePlayingTimeLabel
                          player={target.player}
                          className="text-xl text-blue-400"
                        />
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : openSpots.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">Nobody is on the field.</p>
          ) : null}

          {openSpots.length > 0 ? (
            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Open spot
              </h4>
              <ul className="space-y-2">
                {openSpots.map((target) => (
                  <li key={target.slotId}>
                    <button
                      type="button"
                      onClick={() => onPick(target)}
                      aria-label={`Put them in at open ${target.position}`}
                      className="flex min-h-16 w-full touch-manipulation items-center gap-3 rounded-xl border-2 border-dashed border-border bg-card px-3 py-2 text-left active:scale-[0.98] active:border-athletic"
                    >
                      <span className="flex h-11 min-w-12 shrink-0 items-center justify-center rounded-lg bg-neon/20 px-2 text-sm font-black uppercase tracking-wide text-neon">
                        {target.position}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-base font-bold text-muted-foreground">
                        Open
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {onMarkOut ? (
          <div className="shrink-0 border-t border-border px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onMarkOut}
              className="flex min-h-14 w-full touch-manipulation flex-col items-center justify-center rounded-xl border-2 border-danger/40 bg-danger/10 px-4 py-2 text-danger active:scale-[0.98]"
            >
              <span className="text-sm font-black uppercase tracking-wide">Mark out</span>
              <span className="text-[11px] font-semibold text-danger/80">
                Injured, left early, or no reason
              </span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

export const LiveTacticalPitch = forwardRef<LiveTacticalPitchHandle, LiveTacticalPitchProps>(
  function LiveTacticalPitch(
    {
      players,
      halfLengthMinutes,
      maxFieldPlayers,
      periodKey,
      formationId,
      onFormationSwitch,
      onSwap,
      onSubIn,
      onSubOut,
      onReassignPosition,
      onBringIn,
      onMarkOut,
      onSetImpact,
      initialSlotAssignments,
      onSlotAssignmentsChange,
      lineupDraftIsSourceOfTruth = false,
      teamFormat,
      teamId,
      matchId = null,
    },
    ref,
  ) {
    const { formations: savedFormations } = useTeamFormations(teamId)
    const formatForList = teamFormat ?? '9v9'
    const customFormations = useMemo(
      () => savedFormations.filter((formation) => formation.format === formatForList),
      [formatForList, savedFormations],
    )
    const availableFormations = useMemo(
      () => [...getFormationsForFormat(formatForList), ...customFormations],
      [customFormations, formatForList],
    )
    const [slotAssignments, setSlotAssignments] = useState<Record<string, string | null>>({})
    const [slotLabelOverrides, setSlotLabelOverrides] = useState<Record<string, string>>({})
    const slotAssignmentsRef = useRef(slotAssignments)
    slotAssignmentsRef.current = slotAssignments
    const slotLabelOverridesRef = useRef(slotLabelOverrides)
    slotLabelOverridesRef.current = slotLabelOverrides

    useImperativeHandle(ref, () => ({
      getSlotAssignments: () => slotAssignmentsRef.current,
      getSlotLabelOverrides: () => slotLabelOverridesRef.current,
    }))

    const [sheet, setSheet] = useState<SubSheetState | null>(null)
    const [markOutPlayerId, setMarkOutPlayerId] = useState<string | null>(null)
    const [selection, setSelection] = useState<FieldSelection | null>(null)
    const [flashedPlayerIds, setFlashedPlayerIds] = useState<Set<string>>(new Set())
    const hydratedKeyRef = useRef<string | null>(null)
    const skipOnFieldSyncRef = useRef(false)
    const lineupDraftLockedRef = useRef(false)
    const [lineupDraftLocked, setLineupDraftLocked] = useState(false)
    const flashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const formation = getFormationById(formationId, teamFormat, customFormations)
    const playerById = useMemo(() => new Map(players.map((p) => [p.id, p])), [players])
    const slotById = useMemo(() => new Map(formation.slots.map((s) => [s.id, s])), [formation.slots])

    const onFieldPlayers = useMemo(
      () => players.filter((p) => p.attending && p.isOnField),
      [players],
    )
    const occupiedSlotPlayerIds = useMemo(() => {
      const ids = new Set<string>()
      for (const playerId of Object.values(slotAssignments)) {
        if (playerId) ids.add(playerId)
      }
      return ids
    }, [slotAssignments])
    const benchPlayers = useMemo(
      () =>
        players.filter((p) => {
          if (!p.attending || p.isSentOff) return false
          if (lineupDraftLocked) return !occupiedSlotPlayerIds.has(p.id)
          return !p.isOnField
        }),
      [players, occupiedSlotPlayerIds, lineupDraftLocked],
    )
    const sentOffPlayers = useMemo(
      () => players.filter((p) => p.isSentOff),
      [players],
    )
    const outPlayers = useMemo(
      () =>
        players
          .filter((p) => !p.attending && !p.isSentOff)
          .sort((a, b) => (a.number ?? 999) - (b.number ?? 999)),
      [players],
    )

    const sidelineNameMap = useMemo(() => buildSidelineNameMap(players), [players])

    const halfLengthSeconds = halfLengthMinutes * 60

    const pitchPlayers = useMemo(
      () =>
        players.map((p) => ({
          id: p.id,
          name: getSidelineName(p, sidelineNameMap),
          shortName: getSidelineName(p, sidelineNameMap),
          number: p.number,
          showYellowCard: p.yellowCardCount === 1 && !p.isSentOff,
          liveClock: { player: p, halfLengthSeconds },
        })),
      [players, sidelineNameMap, halfLengthSeconds],
    )

    useEffect(() => {
      return () => {
        if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current)
      }
    }, [])

    useEffect(() => {
      setSheet(null)
      setSelection(null)
      setMarkOutPlayerId(null)
    }, [formationId])

    useEffect(() => {
      setSheet(null)
      setSelection(null)
      setMarkOutPlayerId(null)
      lineupDraftLockedRef.current = false
      setLineupDraftLocked(false)
    }, [periodKey])

    useEffect(() => {
      if (lineupDraftIsSourceOfTruth) return
      lineupDraftLockedRef.current = false
      setLineupDraftLocked(false)
    }, [lineupDraftIsSourceOfTruth])

    useEffect(() => {
      if (players.length === 0) return
      if (lineupDraftLockedRef.current) return

      const playerSummaries = players.map((p) => ({
        id: p.id,
        matchPosition: p.matchPosition,
        position: p.position,
      }))
      const onFieldIds = new Set(
        players.filter((p) => p.attending && p.isOnField).map((p) => p.id),
      )
      const locked = hasSlotAssignments(initialSlotAssignments)
      const hydrateKey = `${periodKey}:${formation.id}:${locked ? 'locked' : 'auto'}`

      if (locked) {
        if (hydratedKeyRef.current === hydrateKey) return
        hydratedKeyRef.current = hydrateKey
        setSlotAssignments(
          reconcileSlotAssignments(
            formation,
            initialSlotAssignments,
            playerSummaries,
            onFieldIds,
          ),
        )
        skipOnFieldSyncRef.current = true
        return
      }

      // Locked maps arriving after first paint replace auto-fill; never unlock.
      if (hydratedKeyRef.current?.endsWith(':locked')) return
      if (hydratedKeyRef.current === hydrateKey) return
      hydratedKeyRef.current = hydrateKey

      const reconstructed = slotAssignmentsFromMatchPositions(
        formation.id,
        playerSummaries
          .filter((p) => onFieldIds.has(p.id))
          .map((p) => ({
            playerId: p.id,
            position: (p.matchPosition ?? p.position ?? '').trim(),
          })),
        formation.format,
      )
      setSlotAssignments(
        reconcileSlotAssignments(formation, reconstructed, playerSummaries, onFieldIds),
      )
      skipOnFieldSyncRef.current = true
    }, [periodKey, formation, players, initialSlotAssignments])

    useEffect(() => {
      if (lineupDraftLockedRef.current) return
      if (skipOnFieldSyncRef.current) {
        skipOnFieldSyncRef.current = false
        return
      }

      const onFieldIds = new Set(onFieldPlayers.map((p) => p.id))
      const playerSummaries = players.map((p) => ({
        id: p.id,
        matchPosition: p.matchPosition,
        position: p.position,
      }))

      setSlotAssignments((prev) => {
        const next = reconcileSlotAssignments(formation, prev, playerSummaries, onFieldIds)
        const sameSlots = formation.slots.every((slot) => prev[slot.id] === next[slot.id])
        return sameSlots ? prev : next
      })
    }, [onFieldPlayers, formation, players])

    // Occupied slots stay visible after a ready-to-start edit even if a stale
    // hydrate briefly flips isOnField. Unlocked play still hides benched IDs.
    const displaySlotAssignments = useMemo(() => {
      if (lineupDraftLocked) return slotAssignments
      const next: Record<string, string | null> = { ...slotAssignments }
      for (const [slotId, playerId] of Object.entries(next)) {
        if (!playerId) continue
        const player = playerById.get(playerId)
        if (!player?.isOnField) next[slotId] = null
      }
      return next
    }, [slotAssignments, playerById, lineupDraftLocked])

    const flashPlayers = useCallback((playerIds: string[]) => {
      if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current)
      setFlashedPlayerIds(new Set(playerIds))
      flashTimeoutRef.current = setTimeout(() => setFlashedPlayerIds(new Set()), 700)
    }, [])

    const applySlotDraft = useCallback(
      (next: Record<string, string | null>) => {
        if (lineupDraftIsSourceOfTruth) {
          lineupDraftLockedRef.current = true
          setLineupDraftLocked(true)
          onSlotAssignmentsChange?.(next)
        }
        setSlotAssignments(next)
      },
      [lineupDraftIsSourceOfTruth, onSlotAssignmentsChange],
    )

    const getOnFieldPlayerAtSlot = useCallback(
      (slotId: string): string | null => {
        const playerId = slotAssignments[slotId] ?? null
        if (!playerId) return null
        if (lineupDraftLocked) return playerId
        const player = playerById.get(playerId)
        return player?.isOnField ? playerId : null
      },
      [slotAssignments, playerById, lineupDraftLocked],
    )

    const slotPosition = useCallback(
      (slotId: string) => {
        const slot = slotById.get(slotId)
        if (!slot) return 'UTIL'
        return resolveSlotLabel(slot, slotLabelOverrides)
      },
      [slotById, slotLabelOverrides],
    )

    const handleFieldReassign = useCallback(
      (sourceSlotId: string, targetSlot: FormationSlot, movedPlayerId: string) => {
        const occupantId = slotAssignments[targetSlot.id] ?? null
        const sourceSlot = slotById.get(sourceSlotId)
        if (!sourceSlot) return

        const targetPosition = resolveSlotLabel(targetSlot, slotLabelOverrides)
        const sourcePosition = resolveSlotLabel(sourceSlot, slotLabelOverrides)
        const updates: PositionReassignUpdate[] = [
          {
            playerId: movedPlayerId,
            position: targetPosition,
            previousPosition: sourcePosition,
          },
        ]

        if (occupantId && occupantId !== movedPlayerId) {
          updates.push({
            playerId: occupantId,
            position: sourcePosition,
            previousPosition: targetPosition,
          })
        }

        onReassignPosition(updates)
        applySlotDraft({
          ...slotAssignments,
          [sourceSlotId]: occupantId && occupantId !== movedPlayerId ? occupantId : null,
          [targetSlot.id]: movedPlayerId,
        })
        flashPlayers(updates.map((u) => u.playerId))
      },
      [slotAssignments, slotById, slotLabelOverrides, onReassignPosition, flashPlayers, applySlotDraft],
    )

    const handleSlotTap = useCallback(
      (slotId: string) => {
        const fieldPlayerId = getOnFieldPlayerAtSlot(slotId)

        if (selection) {
          if (selection.slotId === slotId) {
            // Second tap on the same player opens the substitute sheet.
            setSheet({
              mode: 'substitute',
              slotId: selection.slotId,
              fieldPlayerId: selection.playerId,
            })
            setSelection(null)
            return
          }

          const targetSlot = slotById.get(slotId)
          if (targetSlot) {
            handleFieldReassign(selection.slotId, targetSlot, selection.playerId)
          }
          setSelection(null)
          return
        }

        if (fieldPlayerId) {
          setSelection({ slotId, playerId: fieldPlayerId })
          return
        }

        // Empty slot with no selection — insert from bench.
        setSheet({ mode: 'insert', slotId })
      },
      [getOnFieldPlayerAtSlot, selection, slotById, handleFieldReassign],
    )

    const openSubstituteForSelection = useCallback(() => {
      if (!selection) return
      setSheet({
        mode: 'substitute',
        slotId: selection.slotId,
        fieldPlayerId: selection.playerId,
      })
      setSelection(null)
    }, [selection])

    const closeSheet = useCallback(() => setSheet(null), [])

    const handlePickBench = useCallback(
      (benchPlayerId: string) => {
        if (!sheet || sheet.mode === 'sub-in-for') return
        const tacticalPosition = slotPosition(sheet.slotId)
        const benchPlayer = playerById.get(benchPlayerId)
        if (!benchPlayer) return
        if (!lineupDraftLocked && benchPlayer.isOnField) return

        if (sheet.mode === 'substitute') {
          onSwap(benchPlayerId, sheet.fieldPlayerId, tacticalPosition)
          applySlotDraft({ ...slotAssignments, [sheet.slotId]: benchPlayerId })
          flashPlayers([benchPlayerId, sheet.fieldPlayerId])
          setSheet(null)
          return
        }

        const fieldCount = lineupDraftLocked ? occupiedSlotPlayerIds.size : onFieldPlayers.length
        if (fieldCount >= maxFieldPlayers) return
        onSubIn(benchPlayerId, tacticalPosition)
        applySlotDraft({ ...slotAssignments, [sheet.slotId]: benchPlayerId })
        flashPlayers([benchPlayerId])
        setSheet(null)
      },
      [
        sheet,
        slotPosition,
        playerById,
        onSwap,
        onSubIn,
        onFieldPlayers.length,
        occupiedSlotPlayerIds.size,
        maxFieldPlayers,
        flashPlayers,
        lineupDraftLocked,
        slotAssignments,
        applySlotDraft,
      ],
    )

    const handleSubInForPick = useCallback(
      (target: BenchSubTarget) => {
        if (!sheet || sheet.mode !== 'sub-in-for') return
        const benchPlayerId = sheet.benchPlayerId
        const tacticalPosition = slotPosition(target.slotId)
        const benchPlayer = playerById.get(benchPlayerId)
        if (!benchPlayer || benchPlayer.isSentOff) return
        if (!lineupDraftLocked && benchPlayer.isOnField) return

        if (target.fieldPlayerId) {
          onSwap(benchPlayerId, target.fieldPlayerId, tacticalPosition)
          applySlotDraft({ ...slotAssignments, [target.slotId]: benchPlayerId })
          flashPlayers([benchPlayerId, target.fieldPlayerId])
          setSheet(null)
          return
        }

        const fieldCount = lineupDraftLocked ? occupiedSlotPlayerIds.size : onFieldPlayers.length
        if (fieldCount >= maxFieldPlayers) return
        onSubIn(benchPlayerId, tacticalPosition)
        applySlotDraft({ ...slotAssignments, [target.slotId]: benchPlayerId })
        flashPlayers([benchPlayerId])
        setSheet(null)
      },
      [
        sheet,
        slotPosition,
        playerById,
        onSwap,
        onSubIn,
        onFieldPlayers.length,
        occupiedSlotPlayerIds.size,
        maxFieldPlayers,
        flashPlayers,
        lineupDraftLocked,
        slotAssignments,
        applySlotDraft,
      ],
    )

    const handleRemovePlayer = useCallback(() => {
      if (!sheet || sheet.mode !== 'substitute') return
      onSubOut(sheet.fieldPlayerId)
      applySlotDraft({ ...slotAssignments, [sheet.slotId]: null })
      flashPlayers([sheet.fieldPlayerId])
      setSheet(null)
    }, [sheet, onSubOut, flashPlayers, slotAssignments, applySlotDraft])

    const handleBenchTapWhileSelected = useCallback(
      (benchPlayerId: string) => {
        if (!selection) return
        const tacticalPosition = slotPosition(selection.slotId)
        const benchPlayer = playerById.get(benchPlayerId)
        if (!benchPlayer) return
        if (!lineupDraftLocked && benchPlayer.isOnField) return

        onSwap(benchPlayerId, selection.playerId, tacticalPosition)
        applySlotDraft({ ...slotAssignments, [selection.slotId]: benchPlayerId })
        flashPlayers([benchPlayerId, selection.playerId])
        setSelection(null)
      },
      [
        selection,
        slotPosition,
        playerById,
        onSwap,
        flashPlayers,
        lineupDraftLocked,
        slotAssignments,
        applySlotDraft,
      ],
    )

    const handleFormationChange = (nextId: string) => {
      if (nextId === formationId) return
      if (teamFormat && !availableFormations.some((entry) => entry.id === nextId)) return

      const nextFormation = getFormationById(nextId, teamFormat, customFormations)
      const onFieldIds = lineupDraftLocked
        ? occupiedSlotPlayerIds
        : new Set(onFieldPlayers.map((p) => p.id))
      const remap = remapFormationSlotAssignments(
        slotAssignments,
        nextFormation,
        players.map((p) => ({
          id: p.id,
          matchPosition: p.matchPosition,
          position: p.position,
        })),
        {
          eligiblePlayerIds: onFieldIds,
          mapSlotToPosition: (slot) => resolveSlotLabel(slot, slotLabelOverrides),
          fromFormation: formation,
        },
      )

      skipOnFieldSyncRef.current = true
      setSheet(null)
      setSelection(null)
      onFormationSwitch(nextId, remap)
      applySlotDraft(remap.slotAssignments)
      setSlotLabelOverrides((prev) => {
        if (customFormations.some((entry) => entry.id === nextId)) return {}
        const next: Record<string, string> = {}
        for (const slot of nextFormation.slots) {
          if (prev[slot.id]) next[slot.id] = prev[slot.id]
        }
        return next
      })
    }

    const benchSubIn = sheet?.mode === 'sub-in-for' ? sheet : null

    const benchSubOptions = useMemo(() => {
      const empty = { replacements: [] as BenchSubTarget[], openSpots: [] as BenchSubTarget[] }
      if (!benchSubIn) return empty

      const fieldCount = lineupDraftLocked ? occupiedSlotPlayerIds.size : onFieldPlayers.length
      const canInsert = fieldCount < maxFieldPlayers
      const replacements: BenchSubTarget[] = []
      const openSpots: BenchSubTarget[] = []
      const slots = [...formation.slots].sort((a, b) => a.y - b.y || a.x - b.x)

      for (const slot of slots) {
        const playerId = displaySlotAssignments[slot.id] ?? null
        const position = resolveSlotLabel(slot, slotLabelOverrides)
        if (playerId) {
          if (playerId === benchSubIn.benchPlayerId) continue
          const player = playerById.get(playerId)
          if (!player) continue
          if (!lineupDraftLocked && !player.isOnField) continue
          replacements.push({
            slotId: slot.id,
            position,
            fieldPlayerId: playerId,
            player,
            displayName: formatPlayerLabel(player, sidelineNameMap),
          })
          continue
        }
        if (!canInsert) continue
        openSpots.push({
          slotId: slot.id,
          position,
          fieldPlayerId: null,
          player: null,
          displayName: 'Open',
        })
      }

      return { replacements, openSpots }
    }, [
      benchSubIn,
      lineupDraftLocked,
      occupiedSlotPlayerIds.size,
      onFieldPlayers.length,
      maxFieldPlayers,
      formation.slots,
      displaySlotAssignments,
      slotLabelOverrides,
      playerById,
      sidelineNameMap,
    ])

    const benchSubName = useMemo(() => {
      if (!benchSubIn) return ''
      const player = playerById.get(benchSubIn.benchPlayerId)
      return player ? formatPlayerLabel(player, sidelineNameMap) : 'Player'
    }, [benchSubIn, playerById, sidelineNameMap])

    const sheetTitle = useMemo(() => {
      if (!sheet || sheet.mode === 'sub-in-for') return ''
      if (sheet.mode === 'substitute') {
        const player = playerById.get(sheet.fieldPlayerId)
        const name = player ? formatPlayerLabel(player, sidelineNameMap) : 'Player'
        return `Substitute ${name}`
      }
      const slot = slotById.get(sheet.slotId)
      const label = slot ? resolveSlotLabel(slot, slotLabelOverrides) : 'Slot'
      return `Insert into ${label}`
    }, [sheet, playerById, sidelineNameMap, slotById, slotLabelOverrides])

    // Highlight selection or a brief flash after a move/sub.
    const highlightedPlayerId =
      selection?.playerId ?? (flashedPlayerIds.size === 1 ? [...flashedPlayerIds][0] : null)
    const selectedPlayer = selection ? playerById.get(selection.playerId) : null

    return (
      <div className="flex min-h-0 flex-1 flex-col gap-2 md:block md:flex-none md:space-y-4">
        <TacticBoardEntry
          teamId={teamId ?? null}
          matchId={matchId}
          phase="live"
          format={formatForList}
          className="hidden md:flex"
        />

        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(4.5rem,1.4fr)_auto] items-center gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
          <h2 className="flex min-w-0 items-center gap-1 font-display text-xs font-bold uppercase tracking-wide text-neon md:gap-2 md:text-xl">
            <Users className="size-4 shrink-0 md:size-5" />
            <span className="truncate">Live Formation</span>
          </h2>
          <span className="shrink-0 rounded bg-neon/20 px-2 py-0.5 text-xs font-bold text-neon">
            <span className="md:hidden">
              {onFieldPlayers.length}/{maxFieldPlayers}
            </span>
            <span className="hidden md:inline">
              {onFieldPlayers.length}/{maxFieldPlayers} on field
            </span>
          </span>
          <select
            value={formation.id}
            onChange={(e) => handleFormationChange(e.target.value)}
            aria-label="Formation"
            className="col-start-3 row-start-1 min-h-11 w-full min-w-0 touch-manipulation rounded-lg border border-border bg-card px-2 py-2 text-sm font-bold text-foreground focus:border-neon focus:outline-none focus:ring-2 focus:ring-neon/30 md:col-span-2 md:col-start-1 md:row-start-2 md:mt-2 md:px-3 md:py-3"
          >
            <optgroup label="Standard">
              {availableFormations
                .filter((formationOption) => !customFormations.some((entry) => entry.id === formationOption.id))
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
            </optgroup>
            {customFormations.length > 0 ? (
              <optgroup label="Saved">
                {customFormations.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
          <TacticBoardEntry
            teamId={teamId ?? null}
            matchId={matchId}
            phase="live"
            format={formatForList}
            compact
            className="col-start-4 row-start-1 md:hidden"
          />
        </div>

        <p className="hidden text-sm text-muted-foreground md:block">
          Tap a player, then tap another slot to move or swap positions. Tap the same player again
          (or Substitute) to bring someone on. Tap a bench player to choose who they replace — Mark
          out is at the bottom of that list. Amber on the
          pitch means a long stint (~75% of the half). Amber on the bench means they need to come
          on soon to play at least half of it.
        </p>

        {selection && selectedPlayer ? (
          <div className="hidden shrink-0 flex-wrap items-center gap-2 rounded-xl border border-neon/40 bg-neon/10 px-3 py-2 md:flex">
            <p className="min-w-0 flex-1 text-xs font-semibold text-foreground">
              Selected{' '}
              <span className="font-bold">
                {formatPlayerLabel(selectedPlayer, sidelineNameMap)}
              </span>
              — tap a slot to move, or substitute.
            </p>
            <button
              type="button"
              onClick={openSubstituteForSelection}
              className="min-h-10 shrink-0 touch-manipulation rounded-lg bg-neon px-3 py-2 text-xs font-black uppercase tracking-wide text-neon-foreground active:scale-[0.98]"
            >
              Substitute
            </button>
            <button
              type="button"
              onClick={() => setSelection(null)}
              className="min-h-10 shrink-0 touch-manipulation rounded-lg border border-border bg-card px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted-foreground active:scale-[0.98]"
            >
              Cancel
            </button>
          </div>
        ) : null}

        <FormationPitch
          formation={formation}
          slotAssignments={displaySlotAssignments}
          players={pitchPlayers}
          slotLabelOverrides={slotLabelOverrides}
          selectedPlayerId={highlightedPlayerId}
          onAssignPlayer={() => {
            /* DnD disabled in live mode — use tap-to-move instead */
          }}
          onSlotTap={handleSlotTap}
          enableDragDrop={false}
          renderOccupiedExtra={
            onSetImpact
              ? (playerId) => {
                  const player = playerById.get(playerId)
                  if (!player?.isOnField) return null
                  return (
                    <ImpactToggleGroup
                      impact={player.impact}
                      onSetImpact={(impact) => onSetImpact(player.id, impact)}
                      compact
                    />
                  )
                }
              : undefined
          }
          capPhonePitch
          pitchFrameClassName={LIVE_PITCH_FRAME}
          className={LIVE_PITCH_BENCH_LAYOUT}
        >
          {selection && selectedPlayer ? (
            <div className="z-20 -mt-14 mb-1 flex shrink-0 items-center gap-2 rounded-xl border border-neon/40 bg-background/95 px-2.5 py-1.5 shadow-lg md:hidden">
              <p className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">
                <span className="font-bold">
                  {formatPlayerLabel(selectedPlayer, sidelineNameMap)}
                </span>
                {' '}
                — tap a bench player to swap in.
              </p>
              <button
                type="button"
                onClick={openSubstituteForSelection}
                className="min-h-11 shrink-0 touch-manipulation rounded-lg bg-neon px-2.5 py-2 text-[11px] font-black uppercase tracking-wide text-neon-foreground active:scale-[0.98]"
              >
                Sub
              </button>
              <button
                type="button"
                onClick={() => setSelection(null)}
                className="min-h-11 shrink-0 touch-manipulation rounded-lg border border-border bg-card px-2.5 py-2 text-[11px] font-bold uppercase tracking-wide text-muted-foreground active:scale-[0.98]"
              >
                Cancel
              </button>
            </div>
          ) : null}
          <div className={LIVE_PITCH_BENCH_SIDEBAR}>
            <div className="rounded-xl border-2 border-dashed border-border bg-secondary/20 p-2 md:p-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
                  Bench
                </h3>
                <span className="text-xs font-semibold text-muted-foreground">
                  {benchPlayers.length} players
                </span>
              </div>

              {benchPlayers.length === 0 ? (
                <p className="py-3 text-center text-sm text-muted-foreground">No bench players</p>
              ) : (
                <ul className="space-y-1.5 md:space-y-2">
                  {benchPlayers.map((player) => (
                    <BenchPlayerRow
                      key={player.id}
                      player={player}
                      displayName={getSidelineName(player, sidelineNameMap)}
                      halfLengthMinutes={halfLengthMinutes}
                      onTap={
                        selection
                          ? () => handleBenchTapWhileSelected(player.id)
                          : () => setSheet({ mode: 'sub-in-for', benchPlayerId: player.id })
                      }
                      actionLabel={selection ? 'Swap in' : 'Sub in'}
                      onSetImpact={
                        onSetImpact ? (impact) => onSetImpact(player.id, impact) : undefined
                      }
                    />
                  ))}
                </ul>
              )}
            </div>

            {outPlayers.length > 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card/50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
                    Out
                  </h3>
                  <span className="text-xs font-semibold text-muted-foreground">
                    {outPlayers.length}
                  </span>
                </div>
                <ul className="space-y-2">
                  {outPlayers.map((player) => {
                    const reason = absenceReasonLabel(player.absenceReason)
                    const displayName = getSidelineName(player, sidelineNameMap)
                    return (
                      <li key={player.id}>
                        <div className="flex min-h-11 w-full items-center gap-2 rounded-xl border-2 border-dashed border-border bg-card/70 px-2.5 py-1 md:min-h-[52px] md:gap-3 md:px-3 md:py-3">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border-2 border-border bg-secondary text-[10px] font-semibold tabular-nums text-muted-foreground">
                            {formatJersey(player.number)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-baseline gap-2">
                              <span className="truncate text-sm font-bold text-foreground md:text-base">
                                {displayName}
                              </span>
                              <LivePlayingTimeLabel
                                player={player}
                                className="shrink-0 text-sm text-muted-foreground md:text-xl"
                              />
                              {reason ? (
                                <span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-danger md:hidden">
                                  {reason}
                                </span>
                              ) : null}
                            </div>
                            {reason ? (
                              <span className="hidden text-[10px] font-bold uppercase tracking-wide text-danger md:inline">
                                {reason}
                              </span>
                            ) : null}
                          </div>
                          {onBringIn ? (
                            <button
                              type="button"
                              onClick={() => onBringIn(player.id)}
                              className="min-h-11 shrink-0 touch-manipulation rounded-lg bg-neon px-3 py-2 text-xs font-black uppercase tracking-wide text-neon-foreground active:scale-[0.98]"
                            >
                              Bring in
                            </button>
                          ) : null}
                        </div>
                      </li>
                    )
                  })}
                </ul>
                <p className="mt-2 text-[10px] text-muted-foreground">
                  Bring them in to put them on the bench.
                </p>
              </div>
            ) : null}

            {sentOffPlayers.length > 0 ? (
              <div className="rounded-xl border-2 border-danger/30 bg-danger/5 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-bold uppercase tracking-wide text-danger">
                    Sent Off
                  </h3>
                  <span className="text-xs font-semibold text-muted-foreground">
                    {sentOffPlayers.length}
                  </span>
                </div>
                <ul className="space-y-2">
                  {sentOffPlayers.map((player) => (
                    <BenchPlayerRow
                      key={player.id}
                      player={player}
                      displayName={getSidelineName(player, sidelineNameMap)}
                      halfLengthMinutes={halfLengthMinutes}
                    />
                  ))}
                </ul>
                <p className="mt-2 text-[10px] text-muted-foreground">
                  Red-carded players stay locked out for the rest of the match.
                </p>
              </div>
            ) : null}
          </div>
        </FormationPitch>

        {markOutPlayerId && onMarkOut ? (
          <MarkPlayerOutSheet
            playerName={getSidelineName(
              playerById.get(markOutPlayerId) ?? {
                id: markOutPlayerId,
                firstName: 'Player',
                lastName: '',
              },
              sidelineNameMap,
            )}
            onChoose={(reason) => {
              onMarkOut(markOutPlayerId, reason)
              setMarkOutPlayerId(null)
            }}
            onClose={() => setMarkOutPlayerId(null)}
          />
        ) : null}

        {sheet && sheet.mode !== 'sub-in-for' ? (
          <SubstituteSheet
            title={sheetTitle}
            benchPlayers={benchPlayers}
            sidelineNameMap={sidelineNameMap}
            halfLengthMinutes={halfLengthMinutes}
            onPickBench={handlePickBench}
            onRemove={sheet.mode === 'substitute' ? handleRemovePlayer : undefined}
            onClose={closeSheet}
          />
        ) : null}

        {benchSubIn ? (
          <SubInForSheet
            benchName={benchSubName}
            replacements={benchSubOptions.replacements}
            openSpots={benchSubOptions.openSpots}
            onPick={handleSubInForPick}
            onMarkOut={
              onMarkOut
                ? () => {
                    setMarkOutPlayerId(benchSubIn.benchPlayerId)
                    setSheet(null)
                  }
                : undefined
            }
            onClose={closeSheet}
          />
        ) : null}
      </div>
    )
  },
)
