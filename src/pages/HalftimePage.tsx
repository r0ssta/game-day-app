import { useMemo, useState, type MutableRefObject } from 'react'
import { MarkPlayerOutSheet } from '@/components/MarkPlayerOutSheet'
import { absenceReasonLabel } from '@/lib/match-availability'
import { ScreenHeader } from '@/components/AppNavigation'
import { StaffPresenceCluster } from '@/components/StaffPresenceCluster'
import type { MatchPresenceMember } from '@/lib/match-presence'
import { TacticBoardEntry } from '@/components/TacticBoardEntry'
import { TacticalPitchLineup } from '@/components/TacticalPitchLineup'
import { APP_CONTAINER, APP_SHELL } from '@/lib/layout'
import { getMaxFieldPlayers, hasSlotAssignments } from '@/lib/lineup'
import {
  formatClock,
  formatMatchClockParts,
} from '@/lib/match-clock'
import {
  formatPeriodLong,
  intermissionTitle,
  startNextPeriodButtonLabel,
} from '@/lib/match-periods'
import { getRoleSecondsAsOf } from '@/lib/play-time'
import { formatPlayingTimeBarLabel, maxPlayingTimeSeconds } from '@/lib/playing-time-bar'
import {
  buildSidelineNameMap,
  formatPlayerFullName,
  getSidelineName,
} from '@/lib/player-names'
import type { FormationRole } from '@/lib/formations'
import type { TeamFormat } from '@/lib/team-format'
import type { AbsenceReason, MatchPlayer, TotalPeriods } from '@/types/match'

export type HalftimePageProps = {
  teamName: string
  opponent: string
  seconds: number
  halfLengthMinutes: number
  endedPeriod: number
  nextPeriod: number
  totalPeriods: TotalPeriods
  players: MatchPlayer[]
  secondHalfFormation: string
  onSetSecondHalfFormation: (formationId: string) => void
  secondHalfStarters: Record<string, boolean>
  initialSlotAssignments?: Record<string, string | null>
  initialSlotLabelOverrides?: Record<string, string>
  onSlotAssignmentsChange?: (assignments: Record<string, string | null>) => void
  onSlotLabelOverridesChange?: (overrides: Record<string, string>) => void
  assignmentsResetKey: string | number
  halftimeAssignmentsRef: MutableRefObject<Record<string, string | null> | null>
  halftimeLabelOverridesRef?: MutableRefObject<Record<string, string> | null>
  lineupPresets: { id: string; preset_name: string }[]
  onLoadLineupPreset: (presetId: string) => void
  onAssignSecondHalfStarter: (playerId: string, role: FormationRole, tacticalPosition: string) => void
  onRemoveSecondHalfStarter: (playerId: string) => void
  /** Put an out player back on the bench for the next period. */
  onBringIn?: (playerId: string) => void
  /** Mark a benched player out, with an optional reason. */
  onMarkOut?: (playerId: string, reason: AbsenceReason | null) => void
  onBeginSecondHalf: () => void
  canBeginSecondHalf: boolean
  onBackToHome: () => void
  activeTeamFormat: TeamFormat
  /** When true, the goalkeeper already on the field keeps the gloves in the suggestion. */
  gkPlaysFullHalf: boolean
  teamId: string | null
  matchId: string | null
  otherStaff?: MatchPresenceMember[]
}

export function HalftimePage({
  teamName,
  opponent,
  seconds,
  halfLengthMinutes,
  endedPeriod,
  nextPeriod,
  totalPeriods,
  players,
  secondHalfFormation,
  onSetSecondHalfFormation,
  secondHalfStarters,
  initialSlotAssignments,
  initialSlotLabelOverrides,
  onSlotAssignmentsChange,
  onSlotLabelOverridesChange,
  assignmentsResetKey,
  halftimeAssignmentsRef,
  halftimeLabelOverridesRef,
  lineupPresets,
  onLoadLineupPreset,
  onAssignSecondHalfStarter,
  onRemoveSecondHalfStarter,
  onBringIn,
  onMarkOut,
  onBeginSecondHalf,
  canBeginSecondHalf,
  onBackToHome,
  activeTeamFormat,
  gkPlaysFullHalf,
  teamId,
  matchId,
  otherStaff = [],
}: HalftimePageProps) {
  const [selectedPresetId, setSelectedPresetId] = useState('')
  const [markOutPlayerId, setMarkOutPlayerId] = useState<string | null>(null)
  const maxFieldPlayers = getMaxFieldPlayers(activeTeamFormat)
  const sidelineNameMap = useMemo(() => buildSidelineNameMap(players), [players])
  const firstHalfClock = formatMatchClockParts(seconds)
  const firstHalfEndedLabel = firstHalfClock.addedLabel
    ? `${firstHalfClock.regulation} ${firstHalfClock.addedLabel}`
    : firstHalfClock.regulation
  const title = intermissionTitle(endedPeriod, totalPeriods)
  const endedLabel = formatPeriodLong(endedPeriod, totalPeriods)
  const startNextLabel = startNextPeriodButtonLabel(nextPeriod, totalPeriods)
  const periodStartRemaining = halfLengthMinutes * 60
  const roleSeconds = players.map((player) => ({
    player,
    ...getRoleSecondsAsOf(player, seconds, periodStartRemaining),
  }))
  const maxSeconds = maxPlayingTimeSeconds(
    roleSeconds.map((row) => ({
      fieldSeconds: row.fieldSeconds,
      gkSeconds: row.gkSeconds,
      totalSeconds: row.totalSeconds,
    })),
  )

  return (
    <main className={APP_SHELL}>
      <div className={`${APP_CONTAINER} space-y-3 pt-4 md:pt-5`}>
        <ScreenHeader
          title={title}
          subtitle={`${teamName.trim() || 'Home'} vs ${opponent.trim() || 'Opponent'} · ${endedLabel} ended at ${firstHalfEndedLabel} / ${formatClock(halfLengthMinutes * 60)}`}
          onHome={onBackToHome}
          presence={<StaffPresenceCluster members={otherStaff} />}
        />

        <p className="text-xs font-semibold text-muted-foreground">
          Minutes so far · <span className="text-neon">👟 field</span>
          {' · '}
          <span className="text-amber-400">🧤 goalkeeper</span>
        </p>

        <TacticBoardEntry
          teamId={teamId}
          matchId={matchId}
          phase="halftime"
          format={activeTeamFormat}
        />

        {lineupPresets.length > 0 ? (
          <div>
            <label
              htmlFor="load-halftime-preset"
              className="mb-2 block text-xs font-bold uppercase tracking-widest text-muted-foreground"
            >
              Load Lineup Preset
            </label>
            <select
              id="load-halftime-preset"
              value={selectedPresetId}
              onChange={(e) => {
                const presetId = e.target.value
                setSelectedPresetId(presetId)
                if (presetId) onLoadLineupPreset(presetId)
              }}
              className="w-full rounded-xl border border-border bg-card px-4 py-3 text-base font-semibold text-foreground focus:border-neon focus:outline-none focus:ring-2 focus:ring-neon/30"
            >
              <option value="">Choose a saved lineup…</option>
              {lineupPresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.preset_name}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <TacticalPitchLineup
          title={`${formatPeriodLong(nextPeriod, totalPeriods)} Lineup`}
          formationId={secondHalfFormation}
          onFormationChange={onSetSecondHalfFormation}
          initialSlotAssignments={
            hasSlotAssignments(initialSlotAssignments) ? initialSlotAssignments : undefined
          }
          initialSlotLabelOverrides={initialSlotLabelOverrides}
          assignmentsResetKey={assignmentsResetKey}
          hydrateFromStarters
          assignmentsRef={halftimeAssignmentsRef}
          slotLabelOverridesRef={halftimeLabelOverridesRef}
          onSlotAssignmentsChange={onSlotAssignmentsChange}
          onSlotLabelOverridesChange={onSlotLabelOverridesChange}
          constrainLists={false}
          players={roleSeconds.map(({ player, fieldSeconds, gkSeconds }) => ({
            id: player.id,
            name: formatPlayerFullName(player.firstName, player.lastName),
            shortName: getSidelineName(player, sidelineNameMap),
            number: player.number,
            isGuest: player.isGuest,
            matchPosition: player.matchPosition,
            primaryPosition: player.primaryPosition,
            secondaryPosition: player.secondaryPosition,
            minutesLabel: formatPlayingTimeBarLabel(fieldSeconds, gkSeconds),
            fieldSeconds,
            gkSeconds,
            maxPlayingSeconds: maxSeconds,
            didNotStartFirstHalf: !player.isFirstHalfStarter,
            absenceLabel: absenceReasonLabel(player.absenceReason) ?? undefined,
            lockAttendance: player.isSentOff,
            meta: player.matchPosition,
          }))}
          attending={Object.fromEntries(players.map((p) => [p.id, p.attending]))}
          starters={secondHalfStarters}
          maxFieldPlayers={maxFieldPlayers}
          teamFormat={activeTeamFormat}
          teamId={teamId}
          onAssignStarter={onAssignSecondHalfStarter}
          onRemoveStarter={onRemoveSecondHalfStarter}
          halftimeAssist={{ keepGoalkeeper: gkPlaysFullHalf }}
          onSetAttending={
            onBringIn
              ? (playerId, attending) => {
                  if (attending) onBringIn(playerId)
                }
              : undefined
          }
          onMarkOut={onMarkOut ? (playerId) => setMarkOutPlayerId(playerId) : undefined}
        />
        {markOutPlayerId && onMarkOut ? (
          <MarkPlayerOutSheet
            playerName={(() => {
              const player = players.find((entry) => entry.id === markOutPlayerId)
              return player ? formatPlayerFullName(player.firstName, player.lastName) : 'Player'
            })()}
            onChoose={(reason) => {
              onMarkOut(markOutPlayerId, reason)
              setMarkOutPlayerId(null)
            }}
            onClose={() => setMarkOutPlayerId(null)}
          />
        ) : null}
      </div>

      <div className="sticky bottom-0 z-20 border-t-2 border-border bg-background/95 px-4 pt-3 backdrop-blur supports-[backdrop-filter]:bg-background/90 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
        <div className="mx-auto w-full max-w-md md:max-w-2xl lg:max-w-4xl">
          <button
            type="button"
            onClick={onBeginSecondHalf}
            disabled={!canBeginSecondHalf}
            className="flex w-full min-h-14 touch-manipulation items-center justify-center gap-3 rounded-2xl bg-neon py-5 text-neon-foreground shadow-xl shadow-neon/30 transition-transform active:scale-[0.98] active:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <span className="font-display text-2xl font-black uppercase tracking-wide">
              {startNextLabel}
            </span>
          </button>
        </div>
      </div>
    </main>
  )
}
