import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { Pencil, Users } from 'lucide-react'
import { HalftimeLineupAssist, type HalftimeAssistChip } from '@/components/HalftimeLineupAssist'
import { PlayingTimeBar } from '@/components/PlayingTimeBar'
import {
  compareHalftimeFairness,
  halftimeSuggestionPlayer,
  placeSuggestedLineup,
  suggestNextPeriodLineup,
  type HalftimeSuggestionPlayer,
} from '@/lib/halftime-suggestions'
import { formatPlayingTimeBarLabel } from '@/lib/playing-time-bar'
import {
  FormationDraggableHandle,
  FormationPitch,
} from '@/components/FormationPitch'
import {
  buildAssignmentsFromStarters,
  getDefaultFormationId,
  getFormationById,
  getFormationsForFormat,
  normalizeSlotLabel,
  reconcileSlotAssignments,
  remapFormationSlotAssignments,
  resolveSlotLabel,
  type FormationRole,
  type FormationSlot,
} from '@/lib/formations'
import { formationSlotsForSave } from '@/lib/custom-formations'
import { useTeamFormations } from '@/hooks/useTeamFormations'
import { hasSlotAssignments } from '@/lib/lineup'
import type { TeamFormat } from '@/lib/team-format'
import {
  ROSTER_POSITION_HINT_CLASS,
  isRosterProfilePosition,
  rosterPositionAbbrev,
} from '@/lib/positions'
import { cn } from '@/lib/utils'
import {
  PITCH_BENCH_LAYOUT,
  PITCH_BENCH_LAYOUT_FLOW,
  PITCH_BENCH_SIDEBAR,
  PITCH_BENCH_SIDEBAR_FLOW,
  TOUCH_ICON_BUTTON,
  TOUCH_ROW,
} from '@/lib/layout'

export type PitchLineupPlayer = {
  id: string
  name: string
  /** Sideline-style label for pitch slots; defaults to `name`. */
  shortName?: string
  number: number | null
  isGuest: boolean
  badge?: string
  meta?: string
  /** 1st-half minutes played — shown next to the player name at halftime. */
  minutesLabel?: string
  fieldSeconds?: number
  gkSeconds?: number
  maxPlayingSeconds?: number
  /** Intermission: highlight players who were not in the 1st-half starting XI. */
  didNotStartFirstHalf?: boolean
  /** Injured / left early — shown on the out list during a match. */
  absenceLabel?: string
  /** Sent off — keep them on the list, but don't offer Out / bring-in. */
  lockAttendance?: boolean
  matchPosition?: string
  primaryPosition?: string
  secondaryPosition?: string
}

type TacticalPitchLineupProps = {
  title: string
  players: PitchLineupPlayer[]
  attending: Record<string, boolean>
  starters: Record<string, boolean>
  maxFieldPlayers: number
  onAssignStarter: (playerId: string, role: FormationRole, tacticalPosition: string) => void
  onRemoveStarter: (playerId: string) => void
  onSetAttending?: (playerId: string, attending: boolean) => void
  /**
   * During a match, marking someone out asks for a reason first.
   * When set, the bench Out button calls this instead of dropping them immediately.
   */
  onMarkOut?: (playerId: string) => void
  onEditPlayer?: (playerId: string) => void
  initialFormationId?: string
  formationId?: string
  onFormationChange?: (formationId: string) => void
  hydrateFromStarters?: boolean
  initialSlotAssignments?: Record<string, string | null>
  /** Restored coach positional label overrides when loading a saved preset. */
  initialSlotLabelOverrides?: Record<string, string>
  assignmentsResetKey?: string | number
  assignmentsRef?: MutableRefObject<Record<string, string | null> | null>
  /** Optional ref for coach positional label overrides (setup → match tracking). */
  slotLabelOverridesRef?: MutableRefObject<Record<string, string> | null>
  /** Keep parent state in sync so remounts / preset saves see the latest overrides. */
  onSlotLabelOverridesChange?: (overrides: Record<string, string>) => void
  /** Keep parent slot assignments in sync when the coach leaves and returns to setup. */
  onSlotAssignmentsChange?: (assignments: Record<string, string | null>) => void
  teamFormat?: TeamFormat
  /** When set, coaches can name and save the current shape for this team. */
  teamId?: string | null
  /**
   * Intermission tools: clear the pitch, and suggest the next XI from minutes
   * played and who did not start.
   */
  halftimeAssist?: {
    keepGoalkeeper: boolean
  }
  /**
   * When false, bench/absent lists grow naturally so a parent page can be the only scroller.
   * Default true keeps inner list scroll for filled-height shells.
   */
  constrainLists?: boolean
}

function formatJersey(number: number | null) {
  return number !== null ? String(number) : '—'
}

function GuestBadge() {
  return (
    <span className="rounded-full bg-black/30 px-1 py-0.5 text-[8px] font-bold uppercase text-white">
      G
    </span>
  )
}

function RosterPositionHint({
  position,
  variant,
}: {
  position: string
  variant: 'primary' | 'secondary'
}) {
  const abbrev = rosterPositionAbbrev(position)
  const colorClass = isRosterProfilePosition(position)
    ? ROSTER_POSITION_HINT_CLASS[position]
    : 'bg-secondary text-muted-foreground ring-border'

  return (
    <span
      title={`${variant === 'primary' ? 'Primary' : 'Secondary'}: ${position}`}
      className={cn(
        'inline-flex items-center rounded px-1 py-0.5 text-[9px] font-black uppercase tabular-nums ring-1',
        colorClass,
        variant === 'secondary' && 'opacity-75',
      )}
    >
      {abbrev}
    </span>
  )
}

function PoolPlayerChip({
  player,
  selected,
  onSelect,
  onToggleAttending,
  onEdit,
  showAttendingToggle,
  enableDrag,
  markOutLabel,
  recommendNext = false,
}: {
  player: PitchLineupPlayer
  selected: boolean
  onSelect: () => void
  onToggleAttending?: () => void
  onEdit?: () => void
  showAttendingToggle: boolean
  enableDrag: boolean
  markOutLabel?: string
  recommendNext?: boolean
}) {
  return (
    <div
      className={cn(
        'flex touch-pan-y items-center gap-2 rounded-xl border bg-card px-2 py-2 transition-colors',
        selected ? 'border-neon ring-2 ring-neon/40' : 'border-border',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        className={`flex min-w-0 flex-1 items-center gap-2 text-left ${TOUCH_ROW}`}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-neon/50 bg-neon/10 font-display text-sm font-bold tabular-nums text-neon">
          {formatJersey(player.number)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1">
            <span className="min-w-0 truncate text-sm font-bold text-foreground">{player.name}</span>
            {player.isGuest && <GuestBadge />}
            {recommendNext ? (
              <span className="shrink-0 rounded bg-neon px-1 py-0.5 text-[9px] font-black uppercase tracking-wide text-neon-foreground">
                Next
              </span>
            ) : null}
            {player.didNotStartFirstHalf ? (
              <span
                title="Didn't start 1st half"
                className="shrink-0 rounded bg-amber-400 px-1 py-0.5 text-[9px] font-black uppercase tracking-wide text-slate-900"
              >
                Didn&apos;t start 1st
              </span>
            ) : null}
            {player.primaryPosition && (
              <RosterPositionHint position={player.primaryPosition} variant="primary" />
            )}
            {player.secondaryPosition &&
              player.secondaryPosition !== player.primaryPosition && (
                <RosterPositionHint position={player.secondaryPosition} variant="secondary" />
              )}
          </span>
          {player.fieldSeconds != null && player.gkSeconds != null ? (
            <PlayingTimeBar
              fieldSeconds={player.fieldSeconds}
              gkSeconds={player.gkSeconds}
              maxSeconds={player.maxPlayingSeconds ?? 1}
              className="mt-1 w-full min-w-0"
              labelClassName="text-sm font-black text-foreground"
            />
          ) : player.minutesLabel ? (
            <span className="mt-0.5 block font-display text-lg font-black tabular-nums leading-none text-foreground">
              {player.minutesLabel}
            </span>
          ) : null}
            {player.absenceLabel ? (
            <span className="text-[10px] font-bold uppercase tracking-wide text-danger">
              {player.absenceLabel}
            </span>
          ) : null}
          {player.badge && !player.didNotStartFirstHalf ? (
            <span className="text-[10px] font-semibold text-muted-foreground">{player.badge}</span>
          ) : null}
          {player.meta && <span className="block text-[10px] text-muted-foreground">{player.meta}</span>}
        </span>
      </button>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit ${player.name}`}
          className={`${TOUCH_ICON_BUTTON} bg-secondary`}
        >
          <Pencil className="size-3.5" />
        </button>
      )}
      {enableDrag ? <FormationDraggableHandle playerId={player.id} /> : null}
      {showAttendingToggle && onToggleAttending && (
        <button
          type="button"
          onClick={onToggleAttending}
          className={`${TOUCH_ROW} shrink-0 rounded-md border-2 border-border bg-secondary px-3 text-[10px] font-bold uppercase tracking-wide text-foreground active:scale-95`}
        >
          {markOutLabel ?? 'Absent'}
        </button>
      )}
    </div>
  )
}

export function TacticalPitchLineup({
  title,
  players,
  attending,
  starters,
  maxFieldPlayers,
  onAssignStarter,
  onRemoveStarter,
  onSetAttending,
  onMarkOut,
  onEditPlayer,
  initialFormationId = '3-3-2',
  formationId: controlledFormationId,
  onFormationChange,
  hydrateFromStarters = false,
  initialSlotAssignments,
  initialSlotLabelOverrides,
  assignmentsResetKey,
  assignmentsRef,
  slotLabelOverridesRef,
  onSlotLabelOverridesChange,
  onSlotAssignmentsChange,
  teamFormat,
  teamId,
  constrainLists = true,
  halftimeAssist,
}: TacticalPitchLineupProps) {
  const {
    formations: savedFormations,
    ready: formationsReady,
    saving: savingFormation,
    save,
    remove,
  } = useTeamFormations(teamId)
  const formatForList = teamFormat ?? '9v9'
  const customFormations = useMemo(
    () => savedFormations.filter((formation) => formation.format === formatForList),
    [formatForList, savedFormations],
  )
  const builtInFormations = useMemo(
    () => getFormationsForFormat(formatForList),
    [formatForList],
  )
  const availableFormations = useMemo(
    () => [...builtInFormations, ...customFormations],
    [builtInFormations, customFormations],
  )
  const defaultFormationId = teamFormat ? getDefaultFormationId(teamFormat) : initialFormationId
  const [internalFormationId, setInternalFormationId] = useState(defaultFormationId)
  const formationId = controlledFormationId ?? internalFormationId
  const setFormationId = useCallback(
    (nextId: string) => {
      onFormationChange?.(nextId)
      if (controlledFormationId === undefined) setInternalFormationId(nextId)
    },
    [controlledFormationId, onFormationChange],
  )
  const [slotAssignments, setSlotAssignments] = useState<Record<string, string | null>>(() =>
    hasSlotAssignments(initialSlotAssignments) ? initialSlotAssignments : {},
  )
  const [slotLabelOverrides, setSlotLabelOverrides] = useState<Record<string, string>>(
    () => initialSlotLabelOverrides ?? {},
  )
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null)
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)

  const formation = getFormationById(formationId, teamFormat, customFormations)
  const selectedCustom = customFormations.find((entry) => entry.id === formationId) ?? null
  const pitchSlotsRef = useRef<FormationSlot[]>(formation.slots)
  const [formationName, setFormationName] = useState('')
  const [formationError, setFormationError] = useState<string | null>(null)

  useEffect(() => {
    setFormationName(selectedCustom?.label ?? '')
  }, [selectedCustom?.id, selectedCustom?.label])

  const assignedPlayerIds = useMemo(() => {
    const ids = new Set<string>()
    for (const slot of formation.slots) {
      const playerId = slotAssignments[slot.id]
      if (playerId) ids.add(playerId)
    }
    return ids
  }, [formation.slots, slotAssignments])

  const starterCount = assignedPlayerIds.size

  const suggestionPlayers = useMemo(
    () =>
      players.map((player) =>
        halftimeSuggestionPlayer({
          id: player.id,
          name: player.name,
          attending: attending[player.id] ?? true,
          sentOff: player.lockAttendance,
          didNotStart: player.didNotStartFirstHalf,
          fieldSeconds: player.fieldSeconds,
          gkSeconds: player.gkSeconds,
          matchPosition: player.matchPosition ?? player.meta,
          primaryPosition: player.primaryPosition,
          secondaryPosition: player.secondaryPosition,
        }),
      ),
    [attending, players],
  )

  const suggestion = useMemo(() => {
    if (!halftimeAssist) return null
    return suggestNextPeriodLineup({
      players: suggestionPlayers,
      onFieldIds: assignedPlayerIds,
      maxFieldPlayers,
      keepGoalkeeper: halftimeAssist.keepGoalkeeper,
    })
  }, [assignedPlayerIds, halftimeAssist, maxFieldPlayers, suggestionPlayers])

  const bringOnIds = useMemo(
    () => new Set(suggestion?.bringOn.map((player) => player.id) ?? []),
    [suggestion],
  )

  const poolPlayers = useMemo(() => {
    const pool = players.filter((p) => (attending[p.id] ?? true) && !assignedPlayerIds.has(p.id))
    if (!halftimeAssist) return pool
    const rank = new Map(suggestionPlayers.map((player) => [player.id, player]))
    return [...pool].sort((a, b) => {
      if (Boolean(a.lockAttendance) !== Boolean(b.lockAttendance)) {
        return a.lockAttendance ? 1 : -1
      }
      const left = rank.get(a.id)
      const right = rank.get(b.id)
      if (!left || !right) return 0
      return compareHalftimeFairness(left, right)
    })
  }, [assignedPlayerIds, attending, halftimeAssist, players, suggestionPlayers])

  const absentPlayers = useMemo(
    () => players.filter((p) => attending[p.id] === false),
    [players, attending],
  )

  const pitchPlayers = useMemo(
    () =>
      players.map((p) => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        number: p.number,
        isGuest: p.isGuest,
        minutesLabel: p.minutesLabel,
        didNotStartFirstHalf: p.didNotStartFirstHalf,
      })),
    [players],
  )

  useEffect(() => {
    if (!teamFormat) return
    if (teamId && !formationsReady) return
    if (!availableFormations.some((entry) => entry.id === formationId)) {
      setFormationId(getDefaultFormationId(teamFormat))
    }
  }, [availableFormations, formationId, formationsReady, setFormationId, teamFormat, teamId])

  const publishAssignments = useCallback(
    (next: Record<string, string | null>) => {
      if (assignmentsRef) assignmentsRef.current = next
      onSlotAssignmentsChange?.(next)
    },
    [assignmentsRef, onSlotAssignmentsChange],
  )

  const publishLabelOverrides = useCallback(
    (next: Record<string, string>) => {
      if (slotLabelOverridesRef) slotLabelOverridesRef.current = next
      onSlotLabelOverridesChange?.(next)
    },
    [slotLabelOverridesRef, onSlotLabelOverridesChange],
  )

  useEffect(() => {
    setSlotAssignments((prev) => {
      if (!Object.values(prev).some(Boolean)) return prev
      const eligible = new Set(
        Object.values(prev).filter((id): id is string => Boolean(id)),
      )
      const next = reconcileSlotAssignments(
        formation,
        prev,
        players.map((p) => ({
          id: p.id,
          matchPosition: p.matchPosition ?? p.meta,
          position: p.matchPosition ?? p.meta,
        })),
        eligible,
      )
      if (formation.slots.every((slot) => prev[slot.id] === next[slot.id])) return prev
      publishAssignments(next)
      return next
    })
    // Re-home leftover 9v9 keys when the resolved shape changes (3-3-2 → 2-3-1).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- formation identity only
  }, [formation.id])

  useEffect(() => {
    const restoredOverrides = initialSlotLabelOverrides ?? {}
    if (hasSlotAssignments(initialSlotAssignments)) {
      const eligible = new Set(
        Object.values(initialSlotAssignments).filter((id): id is string => Boolean(id)),
      )
      const reconciled = reconcileSlotAssignments(
        formation,
        initialSlotAssignments,
        players.map((p) => ({
          id: p.id,
          matchPosition: p.matchPosition ?? p.meta,
          position: p.matchPosition ?? p.meta,
        })),
        eligible,
      )
      setSlotAssignments(reconciled)
      setSlotLabelOverrides(restoredOverrides)
      publishAssignments(reconciled)
      publishLabelOverrides(restoredOverrides)
      setSelectedPlayerId(null)
      setSelectedSlotId(null)

      const assignedIds = new Set(
        Object.values(reconciled).filter((id): id is string => Boolean(id)),
      )
      for (const player of players) {
        if (attending[player.id] === false) continue
        if (assignedIds.has(player.id)) {
          const slotId = Object.entries(reconciled).find(([, id]) => id === player.id)?.[0]
          const slot = formation.slots.find((s) => s.id === slotId)
          if (slot) {
            onAssignStarter(player.id, slot.role, resolveSlotLabel(slot, restoredOverrides))
          }
        } else {
          onRemoveStarter(player.id)
        }
      }
      return
    }

    if (hydrateFromStarters) {
      const nextAssignments = buildAssignmentsFromStarters(
        formation,
        players.map((p) => ({
          id: p.id,
          matchPosition: p.matchPosition ?? p.meta,
          position: p.matchPosition ?? p.meta,
        })),
        starters,
      )
      setSlotAssignments(nextAssignments)
      setSlotLabelOverrides(restoredOverrides)
      publishAssignments(nextAssignments)
      publishLabelOverrides(restoredOverrides)
      return
    }

    const emptyAssignments = Object.fromEntries(formation.slots.map((s) => [s.id, null]))
    setSlotAssignments(emptyAssignments)
    setSlotLabelOverrides({})
    // Do not write an empty map into the shared refs. Save reads those refs and an
    // all-null map used to wipe every starter. Leave prior populated refs alone;
    // a first mount with null refs falls back to setup.startFirstHalf.
    // Only re-hydrate when parent explicitly bumps assignmentsResetKey (load preset, reset editor).
    // Do not depend on `players`, `starters`, or `formation` — those change on every assign/render
    // and were wiping drag-and-drop / tap assignments immediately after placement.
  }, [assignmentsResetKey])

  useEffect(() => {
    if (assignmentsRef) assignmentsRef.current = slotAssignments
  }, [assignmentsRef, slotAssignments])

  useEffect(() => {
    if (slotLabelOverridesRef) slotLabelOverridesRef.current = slotLabelOverrides
  }, [slotLabelOverridesRef, slotLabelOverrides])

  // Drop absent players from pitch slots when attendance flips outside this component.
  useEffect(() => {
    setSlotAssignments((prev) => {
      let changed = false
      const next = { ...prev }
      for (const [slotId, playerId] of Object.entries(prev)) {
        if (playerId && attending[playerId] === false) {
          next[slotId] = null
          changed = true
          onRemoveStarter(playerId)
        }
      }
      if (changed) publishAssignments(next)
      return changed ? next : prev
    })
  }, [attending, onRemoveStarter, publishAssignments])

  const assignPlayerToSlot = useCallback(
    (playerId: string, slotId: string) => {
      const slot = formation.slots.find((s) => s.id === slotId)
      if (!slot) return

      const isReplacing = Boolean(slotAssignments[slotId])
      if (!isReplacing && assignedPlayerIds.size >= maxFieldPlayers) return

      setSlotAssignments((prev) => {
        const next = { ...prev }
        for (const [id, assigned] of Object.entries(next)) {
          if (assigned === playerId) next[id] = null
        }
        const displaced = next[slotId]
        next[slotId] = playerId
        if (displaced && displaced !== playerId) onRemoveStarter(displaced)
        publishAssignments(next)
        return next
      })

      onAssignStarter(playerId, slot.role, resolveSlotLabel(slot, slotLabelOverrides))
      setSelectedPlayerId(null)
      setSelectedSlotId(null)
    },
    [
      formation.slots,
      onAssignStarter,
      onRemoveStarter,
      assignedPlayerIds.size,
      maxFieldPlayers,
      slotAssignments,
      slotLabelOverrides,
      publishAssignments,
    ],
  )

  const removePlayerFromSlot = useCallback(
    (slotId: string) => {
      const playerId = slotAssignments[slotId]
      if (!playerId) return
      setSlotAssignments((prev) => {
        const next = { ...prev, [slotId]: null }
        publishAssignments(next)
        return next
      })
      onRemoveStarter(playerId)
    },
    [slotAssignments, onRemoveStarter, publishAssignments],
  )

  const handleSlotClick = (slotId: string) => {
    if (selectedPlayerId) {
      assignPlayerToSlot(selectedPlayerId, slotId)
      return
    }

    if (slotAssignments[slotId]) {
      removePlayerFromSlot(slotId)
      return
    }

    setSelectedSlotId((current) => (current === slotId ? null : slotId))
  }

  const handlePoolSelect = (playerId: string) => {
    if (selectedSlotId) {
      assignPlayerToSlot(playerId, selectedSlotId)
      return
    }
    setSelectedPlayerId((current) => (current === playerId ? null : playerId))
  }

  const handleSlotLabelChange = (slotId: string, label: string) => {
    const normalized = normalizeSlotLabel(label)
    if (!normalized) return
    setSlotLabelOverrides((prev) => {
      const next = { ...prev, [slotId]: normalized }
      publishLabelOverrides(next)
      return next
    })
    const playerId = slotAssignments[slotId]
    if (!playerId) return
    const slot = formation.slots.find((s) => s.id === slotId)
    if (!slot) return
    onAssignStarter(playerId, slot.role, normalized)
  }

  const handleFormationChange = (nextId: string) => {
    if (nextId === formationId) return
    if (teamFormat && !availableFormations.some((entry) => entry.id === nextId)) return

    const nextFormation = getFormationById(nextId, teamFormat, customFormations)
    const selectingCustom = customFormations.some((entry) => entry.id === nextId)
    const labelSource = selectingCustom ? {} : slotLabelOverrides
    const remap = remapFormationSlotAssignments(
      slotAssignments,
      nextFormation,
      players.map((p) => ({
        id: p.id,
        matchPosition: p.matchPosition ?? p.meta,
        position: p.primaryPosition,
      })),
      {
        mapSlotToPosition: (slot) => resolveSlotLabel(slot, labelSource),
        fromFormation: formation,
      },
    )

    for (const playerId of assignedPlayerIds) {
      const stillAssigned = Object.values(remap.slotAssignments).includes(playerId)
      if (!stillAssigned) onRemoveStarter(playerId)
    }

    for (const [slotId, playerId] of Object.entries(remap.slotAssignments)) {
      if (!playerId) continue
      const slot = nextFormation.slots.find((s) => s.id === slotId)
      if (!slot) continue
      onAssignStarter(playerId, slot.role, resolveSlotLabel(slot, labelSource))
    }

    setFormationId(nextId)
    setSlotAssignments(remap.slotAssignments)
    publishAssignments(remap.slotAssignments)
    // Drop overrides for slots that no longer exist on the new formation.
    setSlotLabelOverrides((prev) => {
      if (selectingCustom) {
        publishLabelOverrides({})
        return {}
      }
      const next: Record<string, string> = {}
      for (const slot of nextFormation.slots) {
        if (prev[slot.id]) next[slot.id] = prev[slot.id]
      }
      publishLabelOverrides(next)
      return next
    })
    setSelectedPlayerId(null)
    setSelectedSlotId(null)
  }

  const markPlayerAbsent = (playerId: string) => {
    const slotEntry = Object.entries(slotAssignments).find(([, id]) => id === playerId)
    if (slotEntry) removePlayerFromSlot(slotEntry[0])
    onSetAttending?.(playerId, false)
  }

  const clearField = useCallback(() => {
    if (assignedPlayerIds.size === 0) return
    for (const playerId of assignedPlayerIds) onRemoveStarter(playerId)
    const empty = Object.fromEntries(formation.slots.map((slot) => [slot.id, null]))
    setSlotAssignments(empty)
    publishAssignments(empty)
    setSelectedPlayerId(null)
    setSelectedSlotId(null)
  }, [assignedPlayerIds, formation.slots, onRemoveStarter, publishAssignments])

  const applySuggestion = useCallback(() => {
    if (!suggestion || suggestion.playerIds.length === 0) return
    const chosen = new Set(suggestion.playerIds)
    const byId = new Map(players.map((player) => [player.id, player]))
    const ordered = suggestion.playerIds
      .map((id) => byId.get(id))
      .filter((player): player is PitchLineupPlayer => player != null)
    const positioned = ordered.map((player) => ({
      id: player.id,
      matchPosition:
        player.id === suggestion.goalkeeperId
          ? 'GK'
          : (player.matchPosition ?? player.primaryPosition ?? player.meta),
      position: player.primaryPosition ?? player.matchPosition ?? player.meta,
    }))
    const next = placeSuggestedLineup({
      slots: formation.slots,
      current: slotAssignments,
      playerIds: suggestion.playerIds,
      goalkeeperId: suggestion.goalkeeperId,
      players: positioned,
    })
    const nextIds = new Set(Object.values(next).filter((id): id is string => Boolean(id)))
    for (const playerId of assignedPlayerIds) {
      if (!nextIds.has(playerId)) onRemoveStarter(playerId)
    }
    for (const playerId of chosen) {
      if (!nextIds.has(playerId)) onRemoveStarter(playerId)
    }
    for (const [slotId, playerId] of Object.entries(next)) {
      if (!playerId) continue
      const slot = formation.slots.find((entry) => entry.id === slotId)
      if (!slot) continue
      onAssignStarter(playerId, slot.role, resolveSlotLabel(slot, slotLabelOverrides))
    }
    setSlotAssignments(next)
    publishAssignments(next)
    setSelectedPlayerId(null)
    setSelectedSlotId(null)
  }, [
    assignedPlayerIds,
    formation,
    onAssignStarter,
    onRemoveStarter,
    players,
    publishAssignments,
    slotAssignments,
    slotLabelOverrides,
    suggestion,
  ])

  const assistChips = useCallback(
    (group: HalftimeSuggestionPlayer[], markKeeper: boolean): HalftimeAssistChip[] =>
      group.map((player) => {
        const source = players.find((entry) => entry.id === player.id)
        const minutesLabel =
          source?.fieldSeconds != null && source.gkSeconds != null
            ? formatPlayingTimeBarLabel(source.fieldSeconds, source.gkSeconds)
            : `${Math.floor(Math.max(0, player.playedSeconds) / 60)}m`
        return {
          id: player.id,
          name: player.name,
          minutesLabel,
          didNotStart: player.didNotStart,
          inGoal: markKeeper && player.id === suggestion?.goalkeeperId,
        }
      }),
    [players, suggestion?.goalkeeperId],
  )

  const showSuggestion =
    suggestion != null &&
    (suggestion.playerIds.length > 0 || suggestion.comeOff.length > 0 || suggestion.bringOn.length > 0)

  return (
    <section
      aria-label={title}
      className={cn(
        'flex flex-col gap-3',
        constrainLists ? 'min-h-0 flex-1 overflow-hidden' : undefined,
      )}
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-xl font-bold uppercase tracking-wide text-foreground">
          <Users className="size-5 text-athletic" />
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {halftimeAssist ? (
            <button
              type="button"
              onClick={clearField}
              disabled={starterCount === 0}
              className="min-h-11 touch-manipulation rounded-lg border-2 border-border bg-secondary px-3 text-xs font-black uppercase tracking-wide text-foreground active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clear field
            </button>
          ) : null}
          <span
            className={cn(
              'rounded px-2 py-0.5 text-xs font-bold',
              starterCount > maxFieldPlayers ? 'bg-danger/20 text-danger' : 'bg-secondary text-muted-foreground',
            )}
          >
            On field {starterCount}/{maxFieldPlayers}
          </span>
        </div>
      </div>

      {showSuggestion && suggestion ? (
        <HalftimeLineupAssist
          bringOn={assistChips(suggestion.bringOn, true)}
          comeOff={assistChips(suggestion.comeOff, false)}
          unchanged={suggestion.unchanged}
          keeperStays={suggestion.goalkeeperStays}
          canApply={!suggestion.unchanged && suggestion.playerIds.length > 0}
          onApply={applySuggestion}
        />
      ) : null}

      <div className="shrink-0">
        <label
          htmlFor="formation-select"
          className="mb-1.5 block text-xs font-bold uppercase tracking-widest text-muted-foreground"
        >
          Formation
        </label>
        <select
          id="formation-select"
          value={formation.id}
          onChange={(e) => handleFormationChange(e.target.value)}
          className="min-h-11 w-full touch-manipulation rounded-lg border border-border bg-card px-3 py-2.5 text-sm font-bold text-foreground focus:border-neon focus:outline-none focus:ring-2 focus:ring-neon/30"
        >
          <optgroup label="Standard">
            {builtInFormations.map((f) => (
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
        {teamId ? (
          <form
            className="mt-2 flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              if (!teamFormat) return
              setFormationError(null)
              const name = formationName.trim()
              if (!name) {
                setFormationError('Name the formation first.')
                return
              }
              const named = customFormations.find(
                (entry) => entry.label.toLowerCase() === name.toLowerCase(),
              )
              const id = selectedCustom?.id ?? named?.id
              void save({
                id,
                name,
                format: teamFormat,
                slots: formationSlotsForSave(pitchSlotsRef.current, slotLabelOverrides),
              })
                .then((saved) => {
                  setFormationId(saved.id)
                  setSlotLabelOverrides({})
                  publishLabelOverrides({})
                })
                .catch((err: unknown) => {
                  const message =
                    err instanceof Error
                      ? err.message
                      : err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
                        ? err.message
                        : 'Could not save formation'
                  setFormationError(
                    message.toLowerCase().includes('duplicate') || message.toLowerCase().includes('unique')
                      ? 'This team already has a formation with that name.'
                      : message,
                  )
                })
            }}
          >
            <input
              value={formationName}
              onChange={(event) => setFormationName(event.target.value)}
              maxLength={40}
              placeholder="Name this formation"
              aria-label="Formation name"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm font-semibold text-foreground"
            />
            <button
              type="submit"
              disabled={savingFormation || !formationName.trim()}
              className="min-h-11 shrink-0 rounded-lg bg-neon px-3 text-xs font-black uppercase tracking-wide text-neon-foreground disabled:opacity-40"
            >
              {savingFormation ? 'Saving…' : 'Save'}
            </button>
            {selectedCustom ? (
              <button
                type="button"
                disabled={savingFormation}
                onClick={() => {
                  if (!window.confirm(`Delete ${selectedCustom.label}?`)) return
                  setFormationError(null)
                  void remove(selectedCustom.id)
                    .then(() => setFormationId(getDefaultFormationId(teamFormat ?? '9v9')))
                    .catch((err: unknown) => {
                      setFormationError(err instanceof Error ? err.message : 'Could not delete formation')
                    })
                }}
                className="min-h-11 shrink-0 rounded-lg bg-secondary px-3 text-xs font-black uppercase tracking-wide text-foreground disabled:opacity-40"
              >
                Delete
              </button>
            ) : null}
          </form>
        ) : null}
        {formationError ? <p className="mt-1 text-xs font-semibold text-danger">{formationError}</p> : null}
      </div>

      <p className="shrink-0 text-xs text-muted-foreground">
        Pick a shape, drag the dots, and rename a position from the pencil chip — codes like CDM
        or a name like Winger. Save stores that shape for this team.
      </p>

      <FormationPitch
        formation={formation}
        slotAssignments={slotAssignments}
        players={pitchPlayers}
        slotLabelOverrides={slotLabelOverrides}
        selectedPlayerId={selectedPlayerId}
        selectedSlotId={selectedSlotId}
        onAssignPlayer={assignPlayerToSlot}
        onSlotTap={handleSlotClick}
        onSlotLabelChange={handleSlotLabelChange}
        onSlotsChange={(slots) => {
          pitchSlotsRef.current = slots
        }}
        enableDragDrop
        className={constrainLists ? PITCH_BENCH_LAYOUT : PITCH_BENCH_LAYOUT_FLOW}
      >
        <div className={constrainLists ? PITCH_BENCH_SIDEBAR : PITCH_BENCH_SIDEBAR_FLOW}>
          <div
            className={cn(
              'rounded-xl border border-border bg-secondary/20 p-3',
              constrainLists && 'flex min-h-0 flex-1 flex-col overflow-hidden',
            )}
          >
            <div className="mb-2 flex shrink-0 items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wide text-foreground">
                Bench / Unassigned
              </h3>
              <span className="text-xs font-semibold text-muted-foreground">
                {poolPlayers.length} players
              </span>
            </div>
            {poolPlayers.length === 0 ? (
              <p className="py-3 text-center text-sm text-muted-foreground">
                All attending players are on the pitch
              </p>
            ) : (
              <ul
                className={cn(
                  'space-y-2',
                  constrainLists && 'min-h-0 flex-1 overflow-y-auto overscroll-contain',
                )}
              >
                {poolPlayers.map((player) => (
                  <li key={player.id}>
                    <PoolPlayerChip
                      player={player}
                      selected={selectedPlayerId === player.id}
                      onSelect={() => handlePoolSelect(player.id)}
                      onToggleAttending={
                        player.lockAttendance
                          ? undefined
                          : onMarkOut
                            ? () => onMarkOut(player.id)
                            : onSetAttending
                              ? () => markPlayerAbsent(player.id)
                              : undefined
                      }
                      onEdit={onEditPlayer ? () => onEditPlayer(player.id) : undefined}
                      showAttendingToggle={
                        !player.lockAttendance && Boolean(onMarkOut || onSetAttending)
                      }
                      markOutLabel={onMarkOut ? 'Out' : undefined}
                      enableDrag
                      recommendNext={bringOnIds.has(player.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {absentPlayers.length > 0 && (
            <div
              className={cn(
                'rounded-xl border border-dashed border-border bg-card/50 p-3',
                constrainLists && 'flex max-h-[40%] min-h-0 flex-col overflow-hidden',
              )}
            >
              <h3 className="mb-2 shrink-0 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                {onMarkOut ? 'Out' : 'Absent'}
              </h3>
              <ul
                className={cn(
                  'space-y-2',
                  constrainLists && 'min-h-0 flex-1 overflow-y-auto overscroll-contain',
                )}
              >
                {absentPlayers.map((player) => (
                  <li key={player.id}>
                    <PoolPlayerChip
                      player={player}
                      selected={false}
                      onSelect={() => onSetAttending?.(player.id, true)}
                      showAttendingToggle={false}
                      enableDrag={false}
                    />
                  </li>
                ))}
              </ul>
              <p className="mt-2 shrink-0 text-[10px] text-muted-foreground">
                {onMarkOut
                  ? 'Tap a player to put them on the bench.'
                  : 'Tap a player to mark them Attending again. Absent players stay out of lineup, bench, and post-game recap.'}
              </p>
            </div>
          )}
        </div>
      </FormationPitch>
    </section>
  )
}
