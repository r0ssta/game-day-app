import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2, AlertCircle } from 'lucide-react'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { HomeScreen } from '@/components/HomeScreen'
import { SidelineStatsPanel } from '@/components/SidelineStatsPanel'
import { SubCountdownTimer } from '@/components/SubCountdownTimer'
import {
  buildAppNavItems,
  resolveActiveNavSection,
  type AppNavSection,
} from '@/components/AppNavDrawer'
import { GlobalTeamSelector } from '@/components/GlobalTeamSelector'
import { ModalSuspense } from '@/components/Spinner'
import { MatchHeader } from '@/components/MatchHeader'
import { TacticBoardEntry } from '@/components/TacticBoardEntry'
import type { TacticBoardPhase } from '@/lib/tactic-board'
import { QaSpeedControls } from '@/components/QaSpeedControls'
import { PlayerEditModal, type PlayerEditDraft } from '@/components/PlayerEditModal'
import {
  PeriodStartButton,
  StickyMatchActionBar,
  EndPeriodButton,
} from '@/components/match/MatchActionControls'
import {
  LiveTacticalPitch,
  type LiveTacticalPitchHandle,
  type PositionReassignUpdate,
} from '@/components/LiveTacticalPitch'
import { CoachAppLayout } from '@/layouts/CoachAppLayout'
import { BasketballGameRecap } from '@/components/BasketballGameRecap'
import { BasketballHome } from '@/components/BasketballHome'
import { BasketballLiveScreen } from '@/components/BasketballLiveScreen'
import { BasketballMatchSetup } from '@/components/BasketballMatchSetup'
import { BasketballQuarterBreak } from '@/components/BasketballQuarterBreak'
import { isBasketballTeam } from '@/lib/sport'
import { MatchSetupPage } from '@/pages/MatchSetupPage'
import { HalftimePage } from '@/pages/HalftimePage'
import { teamsForSelector } from '@/lib/team-context'
import {
  formatTeamDisplayName,
  normalizeVenue,
  showsCorners,
  venueForAgeGroup,
} from '@/lib/age-groups'
import { resolveTeamAgeGroup } from '@/lib/season-roster'
import type { ReportingTab } from '@/components/reporting/ReportingTabBar'
import {
  GoalWizardModal,
  type GoalWizardStep,
  type GoalWizardTeam,
} from '@/components/GoalWizardModal'
import type {
  ShotSaveTagKind,
  ShotSaveTagSide,
  ShotSaveTagStep,
} from '@/components/ShotSaveTagSheet'
import { OpponentGoalCategorySheet } from '@/components/OpponentGoalCategorySheet'
import { lazyWithChunkReload } from '@/lib/lazy-import'
import { useGameDayApp } from '@/hooks/useGameDayApp'
import {
  ADMIN_ACTIVITY_PATH,
  COACH_APP_PATH,
  coachImpactPath,
  coachTeamPath,
  isImpactReportPath,
  navigateApp,
  parseCoachRoute,
  replaceApp,
} from '@/lib/app-routes'
import { useMatchPresence } from '@/hooks/useMatchPresence'
import { useWakeLock, WAKE_LOCK_BLOCKED_TOAST } from '@/hooks/useWakeLock'
import { useAuth, useAuthHealth } from '@/contexts/AuthContext'
import { isActiveStaffMatchScreen } from '@/lib/live-match-snapshot'
import { formatAppRoleLabel } from '@/lib/staff-roles'
import type { FormationRemapResult } from '@/lib/formations'
import {
  getFormationLabel,
  matchPositionsFromSlotAssignments,
  resolveFormationIdForFormat,
} from '@/lib/formations'
import {
  getAttendingIds,
  getFirstHalfStarterIds,
  getMaxFieldPlayers,
  getSetupLineupBlockReason,
  hasSlotAssignments,
  isHalftimeLineupValid,
} from '@/lib/lineup'
import { resolveSetupLineup } from '@/lib/lineup-presets'
import {
  ENABLE_PARENT_HUB,
  ENABLE_QA_SPEED,
  ENABLE_STAT_TRACKER,
  ENABLE_SUB_ASSISTANT,
  ENABLE_WAKE_LOCK,
} from '@/lib/feature-flags'
import {
  buildParentHubUrl,
  shareParentHubLink,
} from '@/lib/parent-hub'
import {
  applyKickoffSlotLineup,
  applySubIn,
  applySubOut,
  applySubstitution,
  freezeFirstHalfStarters,
  stampAllOnField,
} from '@/lib/play-time'
import {
  isWithinCornerGoalPrompt,
  latestCornerElapsedInPeriod,
} from '@/lib/corner-goals'
import {
  elapsedInHalf,
  earlyPeriodStopPrompt,
  formatClock,
  halfDurationSeconds,
  isInAddedTime,
  needsEarlyPeriodStopConfirmation,
  INDOOR_HALF_LENGTH_STEP_MINUTES,
  persistableClockSeconds,
  resolvePeriodKickoffRemaining,
  type QaSpeedMultiplier,
} from '@/lib/match-clock'
import { useMatchClock } from '@/hooks/useMatchClock'
import { MatchClockProvider, useMatchClockSeconds } from '@/lib/match-clock-store'
import type { RosterProfilePosition } from '@/lib/positions'
import { applyPlusMinusDelta } from '@/lib/plus-minus'
import { buildStatTrackerUrl } from '@/lib/stat-tracker'
import {
  syncMatchRecord,
  ensureStatTrackerToken,
  formatSupabaseError,
  formatPlayerWriteError,
  fetchPendingReviewMatchesByTeamId,
  seasonHasMatches,
  fetchMatchEvents,
  upsertMatchStats,
} from '@/lib/supabase-api'
import { apiLogAvailability, apiLogCard, apiLogFormation, apiLogGoal, apiLogPeriod, apiLogPkAttempt, apiLogScoringPlay, apiLogSubstitution, apiLogTeamEvent, apiUpdatePkAttempt, formatMatchWriteError } from '@/lib/match-api'
import { basketballPlusMinusDelta } from '@/lib/basketball'
import {
  absenceReasonLabel,
  applyAvailabilityChange,
  type AvailabilityChange,
} from '@/lib/match-availability'
import { AUTH_RECONNECT_TOAST } from '@/lib/auth-session'
import {
  assertMatchActionOk,
  type GoalType,
  type OpponentGoalCategory,
  type RemoveGoalReason,
  type ShotType,
} from '@/schemas/match-actions'
import { useOptimisticSync } from '@/hooks/useOptimisticSync'
import { liveEventDedupeKey, SERVER_LIVE_EVENT_DEDUPE_MS, shouldAcceptLiveEvent } from '@/lib/live-event-dedupe'
import { goalWizardCloseCommit } from '@/lib/goal-wizard-close'
import {
  rebuildPkRoundsFromEvents,
  shouldAutoEnterPenaltyShootoutAfterExtraTime,
  shouldOfferTiedGameOverride,
  type PkRoundState,
} from '@/lib/penalty-kicks'
import { extraTimeHalfFromStatus, MATCH_STATUS } from '@/lib/match-status'
import { findActiveOnFieldGoalkeeper } from '@/lib/match-shot-save'
import type { DbMatch } from '@/types/database'
import {
  buildSidelineNameMap,
  formatPlayerFullName,
  formatPlayerLabel,
} from '@/lib/player-names'
import type { MatchPlayer } from '@/types/match'
import {
  defaultPeriodLengthMinutes,
  formatPeriodLong,
  periodLengthOptions,
  resolveMatchFormatDefaults,
  startPeriodButtonLabel,
  startExtraTimeButtonLabel,
  endExtraTimeButtonLabel,
  extraTimePeriodLabel,
  extraTimePeriodShort,
  supportsThreePeriodFormat,
} from '@/lib/match-periods'
import { APP_CONTAINER, APP_SHELL_LOCKED } from '@/lib/layout'
import { nextJerseyNumber } from '@/lib/next-jersey-number'
import { parseJerseyNumber } from '@/lib/jersey-number'
import { inferToastTone, type ToastTone } from '@/lib/app-toast'

const ReportingScreen = lazyWithChunkReload(() =>
  import('@/components/ReportingScreen').then((m) => ({ default: m.ReportingScreen })),
)
const ImpactReport = lazyWithChunkReload(() =>
  import('@/pages/ImpactReport').then((m) => ({ default: m.ImpactReport })),
)
const TeamManagementScreen = lazyWithChunkReload(() =>
  import('@/components/TeamManagementScreen').then((m) => ({ default: m.TeamManagementScreen })),
)
const PostGameRecap = lazyWithChunkReload(() =>
  import('@/components/PostGameRecap').then((m) => ({ default: m.PostGameRecap })),
)
const MatchRecapHistoryScreen = lazyWithChunkReload(() =>
  import('@/components/MatchRecapHistoryScreen').then((m) => ({ default: m.MatchRecapHistoryScreen })),
)
const ClubAdminScreen = lazyWithChunkReload(() =>
  import('@/components/ClubAdminScreen').then((m) => ({ default: m.ClubAdminScreen })),
)
const PlatformAdminScreen = lazyWithChunkReload(() =>
  import('@/components/PlatformAdminScreen').then((m) => ({ default: m.PlatformAdminScreen })),
)
const PenaltyShootoutScreen = lazyWithChunkReload(() =>
  import('@/components/PenaltyShootoutScreen').then((m) => ({ default: m.PenaltyShootoutScreen })),
)
const ShotSaveTagSheet = lazyWithChunkReload(() =>
  import('@/components/ShotSaveTagSheet').then((m) => ({ default: m.ShotSaveTagSheet })),
)
const CardWizardModal = lazyWithChunkReload(() =>
  import('@/components/CardWizardModal').then((m) => ({ default: m.CardWizardModal })),
)
const DeleteMatchConfirmModal = lazyWithChunkReload(() =>
  import('@/components/DeleteMatchConfirmModal').then((m) => ({ default: m.DeleteMatchConfirmModal })),
)
const EarlyPeriodStopModal = lazyWithChunkReload(() =>
  import('@/components/EarlyPeriodStopModal').then((m) => ({ default: m.EarlyPeriodStopModal })),
)
const TiedGameModal = lazyWithChunkReload(() =>
  import('@/components/TiedGameModal').then((m) => ({ default: m.TiedGameModal })),
)
const AdjustMatchSettingsSheet = lazyWithChunkReload(() =>
  import('@/components/AdjustMatchSettingsSheet').then((m) => ({
    default: m.AdjustMatchSettingsSheet,
  })),
)
const ModifyGoalsSheet = lazyWithChunkReload(() =>
  import('@/components/ModifyGoalsSheet').then((m) => ({
    default: m.ModifyGoalsSheet,
  })),
)
const TacticBoardSheet = lazyWithChunkReload(() =>
  import('@/components/TacticBoard').then((m) => ({ default: m.TacticBoardSheet })),
)

function menuTacticPhase(appMode: string): TacticBoardPhase {
  if (appMode === 'halftime') return 'halftime'
  if (appMode === 'match' || appMode === 'penalty_shootout') return 'live'
  return 'pregame'
}

function LiveClockValue({ children }: { children: (seconds: number) => ReactNode }) {
  const seconds = useMatchClockSeconds()
  return children(seconds)
}

function AuthReconnectNotice({
  onFailedRef,
}: {
  onFailedRef: { current: (message: string) => void }
}) {
  const authHealth = useAuthHealth()
  useEffect(() => {
    if (authHealth === 'failed') onFailedRef.current(AUTH_RECONNECT_TOAST)
  }, [authHealth, onFailedRef])
  return null
}

export function CoachDashboard() {
  const onAuthFailedRef = useRef<(message: string) => void>(() => {})
  return (
    <>
      <AuthReconnectNotice onFailedRef={onAuthFailedRef} />
      <CoachDashboardScreen onAuthFailedRef={onAuthFailedRef} />
    </>
  )
}

function CoachDashboardScreen({
  onAuthFailedRef,
}: {
  onAuthFailedRef: { current: (message: string) => void }
}) {
  const {
    canAccessClubAdmin,
    canAccessPlatformAdmin,
    canAccessSystemAdmin,
    canDeleteMatchesForTeam,
    canUseSprocketForTeam,
    role,
    user,
    signOut,
    currentClubId,
    currentClubName,
    clubMemberships,
    accessibleClubs,
    setCurrentClubId,
    isPlatformAdmin,
    isSystemAdmin,
    refreshRole,
  } = useAuth()

  const {
    loading,
    loadError,
    teams,
    masterRoster,
    appMode,
    setAppMode,
    resumeLiveMatchScreen,
    persistMatchClock,
    updateHalfLengthMinutes,
    periodStartTime,
    accumulatedSecondsBeforePause,
    beginPeriodClock,
    noteLocalMatchMutation,
    holdLiveRemoteMerge,
    releaseLiveRemoteMerge,
    lockPreKickoffLineupDraft,
    commitReadyToStartLineup,
    claimLocalClock,
    releaseLocalClock,
    matchId,
    players,
    setPlayers,
    homeScore,
    setHomeScore,
    awayScore,
    setAwayScore,
    homeShots,
    setHomeShots,
    awayShots,
    setAwayShots,
    homeSaves,
    setHomeSaves,
    awaySaves,
    setAwaySaves,
    homeCorners,
    setHomeCorners,
    awayCorners,
    setAwayCorners,
    matchClockStore,
    setSeconds,
    period,
    currentPeriod,
    totalPeriods,
    setTotalPeriods,
    running,
    periodClockStarted,
    setPeriodClockStarted,
    setFirstHalfStarterIds,
    rosterLoading,
    activeTeamId,
    unknownRouteTeamId,
    unknownRouteMatchId,
    fallbackTeamId,
    setActiveTeamId,
    activeTeamFormat,
    activeTeamSport,
    activeTeamAgeGroup,
    updateTeamPrimaryCoach,
    activeTeamPrimaryCoachName,
    setupCoachName,
    setSetupCoachName,
    teamCoachingStaff,
    clubStaffCoachNames,
    matchTeamName,
    matchCoachName,
    matchOpponent,
    matchLocationType,
    matchGoesToPks,
    matchIsTournamentKnockout,
    homePkScore,
    setHomePkScore,
    awayPkScore,
    setAwayPkScore,
    pkWinnerIsUs,
    pkGkPlayerId,
    setPkGkPlayerId,
    halfLengthMinutes,
    setHalfLengthMinutes,
    gkPlaysFullHalf,
    setGkPlaysFullHalf,
    subFrequency,
    setSubFrequency,
    setupSubIntervalMinutes,
    setSetupSubIntervalMinutes,
    subIntervalSeconds,
    opponent,
    setOpponent,
    locationType,
    setLocationType,
    tournamentGame,
    setTournamentGame,
    isTestMatch,
    setIsTestMatch,
    matchIsTest,
    goesToPks,
    setGoesToPks,
    isTournamentKnockout,
    setIsTournamentKnockout,
    matchDate,
    setMatchDate,
    matchTime,
    setMatchTime,
    setupLineup,
    matchPositions,
    matchFormations,
    setFirstHalfFormation,
    setSecondHalfFormation,
    setActiveFormation,
    halftimeSecondHalf,
    setHalftimeStarter,
    halftimeSlotAssignments,
    setHalftimeSlotAssignments,
    halftimeSlotLabelOverrides,
    setHalftimeSlotLabelOverrides,
    firstHalfSlotAssignments,
    secondHalfSlotAssignments,
    lineupPresets,
    teamRoster,
    refreshLineupPresets,
    loadFullTeamRoster,
    applyLineupPreset,
    applyHalftimeLineupPreset,
    saveLineupPreset,
    removeLineupPreset,
    setPlayerActive,
    setupSlotAssignments,
    setSetupSlotAssignments,
    setupSlotLabelOverrides,
    setSetupSlotLabelOverrides,
    setupPitchKey,
    halftimePitchKey,
    enterIntermission,
    beginNextPeriod,
    finishGame,
    finalizePenaltyShootout,
    returnToHome,
    openMatchRecap,
    matchStatus,
    hasLiveMatch,
    hasPendingRecap,
    createTeam,
    updateTeamProfile,
    setTeamActive,
    seasons,
    activeSeason,
    createSeasonRecord,
    updateSeasonRecord,
    activateSeason,
    archiveSeasonRecord,
    addPlayer,
    addGuestFromPool,
    fetchAgeGroupPoolPlayers,
    createPoolPlayer,
    assignPlayerToSeasonRoster,
    removePlayerFromSeasonRoster,
    updatePlayer,
    beginMatch,
    schedulePreloadedMatch,
    startLiveMatch,
    setPlayerAttending,
    setStartFirstHalf,
    setSetupMatchPosition,
    scheduledMatches,
    scheduledLoading,
    refreshScheduledMatches,
    createScheduledMatch,
    removeScheduledMatch,
    loadScheduledMatchIntoSetup,
    editScheduledMatch,
    clearEditingScheduledMatch,
    editingScheduledMatchId,
    openingScheduledEditId,
    deleteMatch,
  } = useGameDayApp()

  const matchClockRef = useRef(matchClockStore)
  matchClockRef.current = matchClockStore

  const otherStaff = useMatchPresence(isActiveStaffMatchScreen(appMode) ? matchId : null)

  // Screen stay-awake is armed only from Start 1st/2nd Half click handlers (user gesture).
  const { isActive: wakeLockActive, requestWakeLock } = useWakeLock({
    activeSession:
      ENABLE_WAKE_LOCK &&
      (appMode === 'match' || appMode === 'halftime' || appMode === 'penalty_shootout'),
  })

  const canDeleteMatches = canDeleteMatchesForTeam(activeTeamId)
  const canUseSprocketIntegration = canUseSprocketForTeam(activeTeamId)

  // Club Directors/Staff + this team's assigned coaches only — never free-typed
  // coaches-table orphans (e.g. accidental "Tisan").
  const allCoachNames = useMemo(() => {
    const names = new Set<string>()
    for (const name of clubStaffCoachNames) {
      const trimmed = name.trim()
      if (trimmed) names.add(trimmed)
    }
    for (const name of teamCoachingStaff.headCoaches) names.add(name)
    for (const name of teamCoachingStaff.assistants) names.add(name)
    return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
  }, [clubStaffCoachNames, teamCoachingStaff])

  const suggestedJersey = nextJerseyNumber(masterRoster)

  const [toast, setToastState] = useState<{ message: string; tone: ToastTone } | null>(null)
  const setToast = useCallback((message: string | null, tone?: ToastTone) => {
    if (!message) {
      setToastState(null)
      return
    }
    setToastState({ message, tone: tone ?? inferToastTone(message) })
  }, [])
  onAuthFailedRef.current = setToast
  const [adjustSettingsOpen, setAdjustSettingsOpen] = useState(false)
  const [modifyGoalsSide, setModifyGoalsSide] = useState<'home' | 'away' | null>(null)
  const [adjustSettingsBusy, setAdjustSettingsBusy] = useState(false)
  const { syncPending, run: runSync } = useOptimisticSync()
  const runOptimisticSync = useCallback(
    <T,>(
      work: () => Promise<T>,
      options: {
        onRevert: () => void
        onErrorToast: (err: unknown) => void
        label?: string
        quiet?: boolean
      },
    ) => {
      holdLiveRemoteMerge()
      return runSync(work, options).finally(() => {
        releaseLiveRemoteMerge()
      })
    },
    [holdLiveRemoteMerge, releaseLiveRemoteMerge, runSync],
  )
  useEffect(() => {
    if (appMode !== 'penalty_shootout' || !matchId) {
      setPkInitialRounds(undefined)
      return
    }
    let cancelled = false
    void fetchMatchEvents(matchId)
      .then((events) => {
        if (!cancelled) setPkInitialRounds(rebuildPkRoundsFromEvents(events))
      })
      .catch(() => {
        if (!cancelled) setPkInitialRounds(undefined)
      })
    return () => {
      cancelled = true
    }
  }, [appMode, matchId])
  const failToast = useCallback(
    (fallback: string) => (err: unknown) => {
      setToast(formatMatchWriteError(err, fallback), 'error')
    },
    [setToast],
  )
  const handleSaveHalfLength = useCallback(
    async (nextMinutes: number) => {
      setAdjustSettingsBusy(true)
      try {
        const applied = await updateHalfLengthMinutes(nextMinutes)
        setAdjustSettingsOpen(false)
        setToast(
          `${totalPeriods === 3 ? 'Period length' : 'Half length'} updated to ${applied}m`,
        )
      } catch (err) {
        setToast(formatSupabaseError(err) || 'Could not update half length')
      } finally {
        setAdjustSettingsBusy(false)
      }
    },
    [updateHalfLengthMinutes, totalPeriods],
  )
  const [pendingReviewMatches, setPendingReviewMatches] = useState<DbMatch[]>([])
  const [recapReturnMode, setRecapReturnMode] = useState<
    'home' | 'recap_history' | 'reporting' | 'basketball' | null
  >(null)
  const [shotSaveTag, setShotSaveTag] = useState<{
    kind: ShotSaveTagKind
    side: ShotSaveTagSide
    step: ShotSaveTagStep
    shotType: ShotType | null
  } | null>(null)
  const [goalWizardOpen, setGoalWizardOpen] = useState(false)
  const [goalWizardTeam, setGoalWizardTeam] = useState<GoalWizardTeam>('us')
  const [goalWizardStep, setGoalWizardStep] = useState<GoalWizardStep>('type')
  const [goalFromCorner, setGoalFromCorner] = useState<boolean | null>(null)
  const [goalShotType, setGoalShotType] = useState<GoalType | null>(null)
  const [goalScorerId, setGoalScorerId] = useState<string | null>(null)
  const [opponentGoalSheetOpen, setOpponentGoalSheetOpen] = useState(false)
  const [cardWizardOpen, setCardWizardOpen] = useState(false)
  const [liveDeleteConfirmOpen, setLiveDeleteConfirmOpen] = useState(false)
  const [liveDeleting, setLiveDeleting] = useState(false)
  const [earlyStopIntent, setEarlyStopIntent] = useState<'period' | 'game' | 'extra_time' | null>(
    null,
  )
  const [tiedGameOpen, setTiedGameOpen] = useState(false)
  const [basketballTieOpen, setBasketballTieOpen] = useState(false)
  const [overtimePending, setOvertimePending] = useState(false)
  const [endingMatch, setEndingMatch] = useState(false)
  const [pkInitialRounds, setPkInitialRounds] = useState<PkRoundState[] | undefined>(undefined)
  const [editDraft, setEditDraft] = useState<PlayerEditDraft | null>(null)
  const [startingMatch, setStartingMatch] = useState(false)
  const [schedulingMatch, setSchedulingMatch] = useState(false)
  const [startingLiveMatchId, setStartingLiveMatchId] = useState<string | null>(null)
  const [qaSpeedMultiplier, setQaSpeedMultiplier] = useState<QaSpeedMultiplier>(1)
  const [navOpen, setNavOpen] = useState(false)
  const [menuTacticOpen, setMenuTacticOpen] = useState(false)
  const [reportingTab, setReportingTab] = useState<ReportingTab>('matches')

  const seasonVenue = normalizeVenue(activeSeason?.venue)
  const seasonTeams = useMemo(
    () =>
      teams.filter(
        (team) =>
          !isBasketballTeam(team) && venueForAgeGroup(team.age_group) === seasonVenue,
      ),
    [seasonVenue, teams],
  )
  const basketballTeams = useMemo(
    () =>
      teams.filter((team) => isBasketballTeam(team) && team.active_status !== false),
    [teams],
  )
  const soccerTeamBeforeBasketballRef = useRef<string | null>(null)
  const cornersVisible = showsCorners({
    venue: activeSeason?.venue,
    ageGroup: teams.find((team) => team.id === activeTeamId)?.age_group,
  })

  const teamOptions = useMemo(
    () =>
      teamsForSelector(
        seasonTeams.map((team) => ({
          id: team.id,
          name: formatTeamDisplayName(team.name, team.age_group),
          activeStatus: team.active_status !== false,
          clubId: team.club_id,
        })),
        { clubId: currentClubId },
      ),
    [currentClubId, seasonTeams],
  )

  const teamSwitchDisabled =
    appMode === 'match' ||
    appMode === 'halftime' ||
    appMode === 'penalty_shootout'

  const navItems = useMemo(
    () =>
      buildAppNavItems({
        activeSection: resolveActiveNavSection(appMode, reportingTab),
        teamReady: Boolean(activeTeamId),
        hasLiveMatch,
        showClubAdmin: canAccessClubAdmin,
        showPlatformAdmin: canAccessPlatformAdmin,
        showSystemAdmin: canAccessSystemAdmin,
      }),
    [
      appMode,
      reportingTab,
      activeTeamId,
      hasLiveMatch,
      canAccessClubAdmin,
      canAccessPlatformAdmin,
      canAccessSystemAdmin,
    ],
  )

  const screenTeamSwitcher = (
    <GlobalTeamSelector
      variant="panel"
      teams={teamOptions}
      activeTeamId={activeTeamId}
      onTeamChange={setActiveTeamId}
      disabled={teamSwitchDisabled}
      disabledReason={teamSwitchDisabled ? 'Team locked during the live match' : undefined}
    />
  )

  useEffect(() => {
    const keepBasketballTeam =
      activeTeamSport === 'basketball' &&
      appMode !== 'home' &&
      appMode !== 'club_admin' &&
      appMode !== 'platform_admin' &&
      appMode !== 'team' &&
      appMode !== 'reporting' &&
      appMode !== 'recap_history' &&
      appMode !== 'impact'
    if (keepBasketballTeam) return
    if (teamSwitchDisabled || !activeTeamId || seasonTeams.length === 0) return
    if (seasonTeams.some((team) => team.id === activeTeamId)) return
    const next = seasonTeams.find((team) => team.active_status !== false) ?? seasonTeams[0]
    if (next) setActiveTeamId(next.id)
  }, [activeTeamId, activeTeamSport, appMode, seasonTeams, setActiveTeamId, teamSwitchDisabled])

  const leaveImpactPath = useCallback(() => {
    if (!isImpactReportPath(window.location.pathname)) return
    if (activeTeamId) replaceApp(coachTeamPath(activeTeamId))
    else replaceApp(COACH_APP_PATH)
  }, [activeTeamId])

  const openImpactReport = useCallback(() => {
    setAppMode('impact')
    const next = coachImpactPath(activeTeamId)
    if (window.location.pathname !== next) {
      navigateApp(next)
    }
  }, [activeTeamId, setAppMode])

  const handleNavNavigate = useCallback(
    (section: AppNavSection) => {
      switch (section) {
        case 'home':
          if (parseCoachRoute(window.location.pathname).matchId) {
            returnToHome()
            break
          }
          leaveImpactPath()
          setAppMode('home')
          break
        case 'active_match':
          if (!activeTeamId) {
            setToast('Select a team on Home first')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          leaveImpactPath()
          if (hasLiveMatch) {
            void resumeLiveMatchScreen()
          } else if (hasPendingRecap && matchId) {
            setRecapReturnMode('home')
            setAppMode('recap')
          } else {
            setAppMode('match_setup')
          }
          break
        case 'season':
          if (!activeTeamId) {
            setToast('Select a team on Home first')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          leaveImpactPath()
          setReportingTab('season')
          setAppMode('reporting')
          break
        case 'impact':
          if (!activeTeamId) {
            setToast('Select a team on Home first')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          openImpactReport()
          break
        case 'recaps':
          if (!activeTeamId) {
            setToast('Select a team on Home first')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          leaveImpactPath()
          setAppMode('recap_history')
          break
        case 'roster':
          if (!activeTeamId) {
            setToast('Select a team on Home first')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          leaveImpactPath()
          setAppMode('team')
          break
        case 'club_admin':
          if (!canAccessClubAdmin) {
            setToast('Club Admin is available to Directors only')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          leaveImpactPath()
          setAppMode('club_admin')
          break
        case 'platform_admin':
          if (!canAccessPlatformAdmin) {
            setToast('Platform Admin is available to platform admins only')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          leaveImpactPath()
          setAppMode('platform_admin')
          break
        case 'system_activity':
          if (!canAccessSystemAdmin) {
            setToast('Activity is available to system admins only')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          navigateApp(ADMIN_ACTIVITY_PATH)
          break
        case 'tactic_board':
          if (!activeTeamId) {
            setToast('Select a team on Home first')
            leaveImpactPath()
            setAppMode('home')
            break
          }
          setMenuTacticOpen(true)
          break
      }
    },
    [
      activeTeamId,
      canAccessClubAdmin,
      canAccessPlatformAdmin,
      canAccessSystemAdmin,
      hasLiveMatch,
      hasPendingRecap,
      leaveImpactPath,
      matchId,
      openImpactReport,
      resumeLiveMatchScreen,
      returnToHome,
      setAppMode,
    ],
  )

  const toastOverlay = toast ? (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[90] flex justify-center px-4">
      <div
        role={toast.tone === 'error' ? 'alert' : 'status'}
        className={
          toast.tone === 'error'
            ? 'flex items-center gap-2 rounded-full bg-danger px-4 py-2.5 text-sm font-bold text-danger-foreground shadow-lg'
            : 'flex items-center gap-2 rounded-full bg-neon px-4 py-2.5 text-sm font-bold text-neon-foreground shadow-lg'
        }
      >
        {toast.tone === 'error' ? (
          <AlertCircle className="size-5" strokeWidth={2.5} />
        ) : (
          <CheckCircle2 className="size-5" strokeWidth={2.5} />
        )}
        {toast.message}
      </div>
    </div>
  ) : null

  const livePitchRef = useRef<LiveTacticalPitchHandle>(null)
  const pendingReadyPlayersRef = useRef<MatchPlayer[] | null>(null)
  const setupAssignmentsRef = useRef<Record<string, string | null> | null>(null)
  const setupLabelOverridesRef = useRef<Record<string, string> | null>(null)
  const halftimeAssignmentsRef = useRef<Record<string, string | null> | null>(null)
  const halftimeLabelOverridesRef = useRef<Record<string, string> | null>(null)

  const endWhistleSecondsRef = useRef<number | null>(null)
  const lastCornerElapsedRef = useRef<{
    period: number
    home: number | null
    away: number | null
  }>({ period: 0, home: null, away: null })

  useEffect(() => {
    if (!matchId || !periodClockStarted) return
    let cancelled = false
    void fetchMatchEvents(matchId)
      .then((events) => {
      if (cancelled) return
      const latest = latestCornerElapsedInPeriod(
        events.map((event) => ({
          id: event.id,
          eventType: event.event_type,
          timestamp: event.timestamp,
          createdAt: event.created_at,
          eventNotes: event.event_notes,
        })),
        currentPeriod,
      )
      const corners = lastCornerElapsedRef.current
      if (corners.period !== currentPeriod) {
        corners.period = currentPeriod
        corners.home = latest.home
        corners.away = latest.away
        return
      }
      if (latest.home != null && (corners.home == null || latest.home > corners.home)) {
        corners.home = latest.home
      }
      if (latest.away != null && (corners.away == null || latest.away > corners.away)) {
        corners.away = latest.away
      }
    })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [matchId, periodClockStarted, currentPeriod, homeCorners, awayCorners])

  useEffect(() => {
    if (!activeTeamId) {
      setPendingReviewMatches([])
      return
    }

    let cancelled = false

    void (async () => {
      try {
        const pending = await fetchPendingReviewMatchesByTeamId(activeTeamId)
        if (!cancelled) setPendingReviewMatches(pending)
      } catch (err) {
        console.warn('[pending review] failed to load', err)
        if (!cancelled) setPendingReviewMatches([])
      }
    })()

    return () => {
      cancelled = true
    }
  }, [activeTeamId, appMode])

  const refreshPendingReviewMatches = useCallback(async () => {
    if (!activeTeamId) {
      setPendingReviewMatches([])
      return
    }
    try {
      const pending = await fetchPendingReviewMatchesByTeamId(activeTeamId)
      setPendingReviewMatches(pending)
    } catch (err) {
      console.warn('[pending review] failed to refresh', err)
    }
  }, [activeTeamId])

  const handleOpenPendingReview = useCallback(
    async (targetMatchId: string) => {
      try {
        setRecapReturnMode('home')
        await openMatchRecap(targetMatchId)
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Failed to open recap')
      }
    },
    [openMatchRecap],
  )

  const handleOpenMatchRecap = useCallback(
    async (
      targetMatchId: string,
      returnTo: 'home' | 'recap_history' | 'reporting' | 'basketball',
    ) => {
      try {
        setRecapReturnMode(returnTo)
        await openMatchRecap(targetMatchId)
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Failed to open recap')
      }
    },
    [openMatchRecap],
  )

  const handleExitRecap = useCallback(() => {
    if (recapReturnMode === 'recap_history') {
      setAppMode('recap_history')
    } else if (recapReturnMode === 'reporting') {
      setAppMode('reporting')
    } else if (recapReturnMode === 'basketball' || activeTeamSport === 'basketball') {
      setAppMode('basketball')
    } else {
      returnToHome()
      void refreshPendingReviewMatches()
    }
    setRecapReturnMode(null)
  }, [activeTeamSport, recapReturnMode, returnToHome, refreshPendingReviewMatches, setAppMode])

  const handleFinalizeRecap = useCallback(async () => {
    handleExitRecap()
  }, [handleExitRecap])

  const handleDeleteMatch = useCallback(
    async (targetMatchId: string) => {
      await deleteMatch(targetMatchId)
      void refreshPendingReviewMatches()
      setGoalWizardOpen(false)
      setGoalWizardTeam('us')
      setGoalWizardStep('type')
      setGoalShotType(null)
      setGoalScorerId(null)
      setOpponentGoalSheetOpen(false)
      setQaSpeedMultiplier(1)
      if (recapReturnMode === 'recap_history') {
        setAppMode('recap_history')
      } else if (recapReturnMode === 'reporting') {
        setAppMode('reporting')
      } else if (recapReturnMode === 'basketball' || activeTeamSport === 'basketball') {
        setAppMode('basketball')
      }
      setRecapReturnMode(null)
    },
    [activeTeamSport, deleteMatch, refreshPendingReviewMatches, recapReturnMode, setAppMode],
  )

  const attendingCount = getAttendingIds(setupLineup).length
  const activeTeamName = (() => {
    const team = teams.find((entry) => entry.id === activeTeamId)
    if (!team) return 'Team'
    return formatTeamDisplayName(team.name, team.age_group)
  })()
  const activeTeamSlug =
    teams.find((entry) => entry.id === activeTeamId)?.slug?.trim() || null

  const maxFieldPlayers = getMaxFieldPlayers(activeTeamFormat)
  const startMatchBlockReason =
    getSetupLineupBlockReason(setupLineup, maxFieldPlayers) ??
    (!setupCoachName.trim() ||
    !allCoachNames.some((name) => name.toLowerCase() === setupCoachName.trim().toLowerCase())
      ? 'Select a head coach'
      : !opponent.trim()
        ? 'Enter an opponent name'
        : null)
  const canStartMatch = startMatchBlockReason === null && Boolean(activeTeamId)
  const canBeginSecondHalf = isHalftimeLineupValid(halftimeSecondHalf, maxFieldPlayers)
  const activeFormation = resolveFormationIdForFormat(
    period === '1st' ? matchFormations.first : matchFormations.second,
    activeTeamFormat,
  )

  const persistReadyToStartLineup = useCallback(
    (slotAssignments: Record<string, string | null>) => {
      if (periodClockStarted || !matchId) return
      const nextPlayers = pendingReadyPlayersRef.current ?? players
      lockPreKickoffLineupDraft()
      void runOptimisticSync(
        () =>
          commitReadyToStartLineup({
            players: nextPlayers,
            slotAssignments,
            formationId: activeFormation,
            slotLabelOverrides: livePitchRef.current?.getSlotLabelOverrides() ?? {},
          }),
        {
          label: 'readyToStartLineup',
          quiet: true,
          onRevert: () => {},
          onErrorToast: failToast('Could not save lineup — try again'),
        },
      )
    },
    [
      periodClockStarted,
      matchId,
      players,
      activeFormation,
      lockPreKickoffLineupDraft,
      commitReadyToStartLineup,
      runOptimisticSync,
      failToast,
    ],
  )

  useMatchClock({
    enabled: appMode === 'match' && Boolean(matchId),
    periodStartTime,
    accumulatedSecondsBeforePause,
    halfLengthMinutes,
    running,
    periodClockStarted,
    speedMultiplier: qaSpeedMultiplier,
    setSeconds,
  })

  useEffect(() => {
    if (!toast) return
    const durationMs =
      toast.tone === 'error' ||
      toast.message === WAKE_LOCK_BLOCKED_TOAST ||
      toast.message === AUTH_RECONNECT_TOAST ||
      toast.message.startsWith('Parent alerts')
        ? 5000
        : 2200
    const id = setTimeout(() => setToast(null), durationMs)
    return () => clearTimeout(id)
  }, [toast])

  useEffect(() => {
    const onPushResult = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          ok?: boolean
          recipients?: number
          sent?: number
          failed?: number
          status?: number
        }>
      ).detail
      if (!detail) return
      if (!detail.ok) {
        if (detail.status === 429) {
          setToast('Slow down — too many match updates. Try again in a few seconds.')
          return
        }
        setToast(`Parent alerts failed to send (${detail.status ?? 'error'})`)
        return
      }
      if ((detail.recipients ?? 0) === 0) {
        setToast(
          'Parent alerts: no devices subscribed — open Hub on the phone and tap Enable Alerts',
        )
        return
      }
      if ((detail.sent ?? 0) === 0 && (detail.failed ?? 0) > 0) {
        setToast('Parent alerts: delivery failed — tap Reconnect alerts on the Hub')
      }
    }
    window.addEventListener('vvfc-web-push-result', onPushResult)
    return () => window.removeEventListener('vvfc-web-push-result', onPushResult)
  }, [])

  useEffect(() => {
    if (appMode === 'club_admin' && !canAccessClubAdmin) {
      setAppMode('home')
    }
    if (appMode === 'platform_admin' && !canAccessPlatformAdmin) {
      setAppMode('home')
    }
  }, [appMode, canAccessClubAdmin, canAccessPlatformAdmin, setAppMode])

  useEffect(() => {
    if (activeTeamId && isImpactReportPath(window.location.pathname)) {
      setAppMode('impact')
    }
  }, [activeTeamId, setAppMode])

  useEffect(() => {
    const needsTeam =
      appMode === 'match_setup' ||
      appMode === 'team' ||
      appMode === 'reporting' ||
      appMode === 'recap_history' ||
      appMode === 'impact'
    if (needsTeam && !activeTeamId) {
      leaveImpactPath()
      setAppMode('home')
    }
  }, [appMode, activeTeamId, leaveImpactPath, setAppMode])

  // U9/U10 league → 3 periods; tournament / older ages → 2 halves.
  useEffect(() => {
    if (appMode !== 'match_setup') return
    if (editingScheduledMatchId) return
    const format = resolveMatchFormatDefaults({
      tournamentGame,
      ageGroup: activeTeamAgeGroup,
      teamFormat: activeTeamFormat,
      venue: activeSeason?.venue,
    })
    setTotalPeriods(format.totalPeriods)
    setHalfLengthMinutes(format.periodLengthMinutes)
  }, [
    appMode,
    activeTeamId,
    activeTeamAgeGroup,
    activeTeamFormat,
    tournamentGame,
    editingScheduledMatchId,
    setTotalPeriods,
    setHalfLengthMinutes,
    activeSeason?.venue,
  ])

  const buildSetupMatchPayload = useCallback(() => {
    if (!activeTeamId) return null
    const team = teams.find((t) => t.id === activeTeamId)
    if (!team) return null

    const liveSlots = setupAssignmentsRef.current
    const slotAssignments = hasSlotAssignments(liveSlots)
      ? liveSlots
      : hasSlotAssignments(setupSlotAssignments)
        ? setupSlotAssignments
        : null
    const liveLabels = setupLabelOverridesRef.current
    const labelOverrides =
      liveLabels && Object.keys(liveLabels).length > 0
        ? liveLabels
        : setupSlotLabelOverrides
    const resolvedLineup = resolveSetupLineup(setupLineup, slotAssignments)
    const resolvedMatchPositions =
      hasSlotAssignments(slotAssignments)
        ? {
            ...matchPositions,
            ...matchPositionsFromSlotAssignments(
              slotAssignments,
              resolveFormationIdForFormat(matchFormations.first, activeTeamFormat),
              activeTeamFormat,
              labelOverrides,
            ),
          }
        : matchPositions
    const attendingPlayers = masterRoster.filter(
      (p) => resolvedLineup.attending[p.id] !== false,
    )
    const absentPlayers = masterRoster.filter(
      (p) => resolvedLineup.attending[p.id] === false,
    )
    const rotationMinutes = setupSubIntervalMinutes
    const allowsThree = supportsThreePeriodFormat({
      ageGroup: team.age_group,
      teamFormat: activeTeamFormat,
      venue: activeSeason?.venue,
    })
    const matchTotalPeriods =
      tournamentGame || !allowsThree ? 2 : totalPeriods === 3 ? 3 : 2

    return {
      teamId: activeTeamId,
      teamName: formatTeamDisplayName(team.name, team.age_group),
      coachName: setupCoachName.trim(),
      opponent,
      locationType,
      tournamentGame,
      isTest: isTestMatch,
      goesToPks,
      isTournamentKnockout,
      halfLength: halfLengthMinutes,
      totalPeriods: matchTotalPeriods as 2 | 3,
      matchDate,
      matchTime,
      attendingPlayers,
      absentPlayers,
      firstHalfStarterIds: getFirstHalfStarterIds(resolvedLineup),
      matchPositions: resolvedMatchPositions,
      firstHalfFormation: resolveFormationIdForFormat(
        matchFormations.first,
        activeTeamFormat,
      ),
      subIntervalSeconds:
        ENABLE_SUB_ASSISTANT && rotationMinutes != null && rotationMinutes > 0
          ? rotationMinutes * 60
          : null,
      gkPlaysFullHalf,
      slotAssignments,
      slotLabelOverrides: labelOverrides,
    }
  }, [
    activeTeamId,
    teams,
    setupLineup,
    setupSlotAssignments,
    setupSlotLabelOverrides,
    matchPositions,
    matchFormations.first,
    activeTeamFormat,
    masterRoster,
    setupSubIntervalMinutes,
    tournamentGame,
    isTestMatch,
    totalPeriods,
    setupCoachName,
    opponent,
    locationType,
    goesToPks,
    halfLengthMinutes,
    matchDate,
    matchTime,
    gkPlaysFullHalf,
    isTournamentKnockout,
    activeSeason?.venue,
  ])

  const handleScheduleMatch = useCallback(async () => {
    if (!canStartMatch || schedulingMatch || startingMatch) return
    const payload = buildSetupMatchPayload()
    if (!payload) return

    setSchedulingMatch(true)
    try {
      await schedulePreloadedMatch({
        ...payload,
        existingMatchId: editingScheduledMatchId ?? undefined,
      })
      setupAssignmentsRef.current = null
      setupLabelOverridesRef.current = null
      setQaSpeedMultiplier(1)
      setToast(
        editingScheduledMatchId
          ? 'Scheduled match updated'
          : 'Match scheduled — use Get Ready for Game on Home when it is time',
      )
    } catch (err) {
      setToast(formatSupabaseError(err))
    } finally {
      setSchedulingMatch(false)
    }
  }, [
    canStartMatch,
    schedulingMatch,
    startingMatch,
    buildSetupMatchPayload,
    schedulePreloadedMatch,
    editingScheduledMatchId,
  ])

  const handleStartMatch = useCallback(async () => {
    if (!canStartMatch || startingMatch || schedulingMatch) return
    const payload = buildSetupMatchPayload()
    if (!payload) return

    setStartingMatch(true)
    try {
      if (editingScheduledMatchId) {
        await schedulePreloadedMatch({
          ...payload,
          existingMatchId: editingScheduledMatchId,
          navigateHome: false,
        })
        await startLiveMatch(editingScheduledMatchId)
      } else {
        await beginMatch(payload)
      }
      setQaSpeedMultiplier(1)
      setToast(`Live match ready · ${formatPeriodLong(1, payload.totalPeriods)}`)
    } catch (err) {
      setToast(formatSupabaseError(err))
    } finally {
      setStartingMatch(false)
    }
  }, [
    canStartMatch,
    startingMatch,
    schedulingMatch,
    buildSetupMatchPayload,
    beginMatch,
    editingScheduledMatchId,
    schedulePreloadedMatch,
    startLiveMatch,
  ])

  const handleEditScheduledMatch = useCallback(
    async (scheduledMatchId: string) => {
      if (openingScheduledEditId) return
      setupAssignmentsRef.current = null
      setupLabelOverridesRef.current = null
      try {
        await editScheduledMatch(scheduledMatchId)
      } catch (err) {
        setToast(formatSupabaseError(err))
      }
    },
    [openingScheduledEditId, editScheduledMatch],
  )

  const handleStartLiveScheduledMatch = useCallback(
    async (scheduledMatchId: string) => {
      if (hasLiveMatch || startingLiveMatchId) return
      setStartingLiveMatchId(scheduledMatchId)
      try {
        const opened = await startLiveMatch(scheduledMatchId)
        setToast(`Ready for ${formatPeriodLong(1, opened.totalPeriods)}`)
      } catch (err) {
        setToast(formatSupabaseError(err))
      } finally {
        setStartingLiveMatchId(null)
      }
    },
    [hasLiveMatch, startingLiveMatchId, startLiveMatch],
  )

  const handleConfirmLiveDeleteMatch = useCallback(async () => {
    if (!matchId) return
    setLiveDeleting(true)
    try {
      await handleDeleteMatch(matchId)
      setLiveDeleteConfirmOpen(false)
      setToast('Match deleted')
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to delete match')
    } finally {
      setLiveDeleting(false)
    }
  }, [matchId, handleDeleteMatch])

  const handleEndGame = useCallback(() => {
    endWhistleSecondsRef.current = matchClockRef.current.get()
    releaseLocalClock()
    if (
      shouldAutoEnterPenaltyShootoutAfterExtraTime({
        homeScore,
        awayScore,
        matchStatus,
      })
    ) {
      setEndingMatch(true)
      void finishGame(endWhistleSecondsRef.current ?? matchClockRef.current.get(), undefined, {
        enterPenaltyShootout: true,
      })
        .then(() => {
          setToast('Still tied after extra time — starting penalty shootout')
        })
        .catch((err) => {
          setToast(err instanceof Error ? err.message : 'Failed to start penalty shootout')
        })
        .finally(() => setEndingMatch(false))
      return
    }
    if (
      activeTeamSport === 'basketball' &&
      homeScore === awayScore &&
      currentPeriod <= totalPeriods
    ) {
      setBasketballTieOpen(true)
      return
    }
    if (
      shouldOfferTiedGameOverride({
        homeScore,
        awayScore,
        isTournamentKnockout: matchIsTournamentKnockout,
        goesToPks: matchGoesToPks,
        matchStatus,
      })
    ) {
      setTiedGameOpen(true)
      return
    }
    const clockSeconds = endWhistleSecondsRef.current ?? matchClockRef.current.get()
    setEndingMatch(true)
    void finishGame(clockSeconds, { endedOnTime: !isInAddedTime(clockSeconds) })
      .then(() => {
        setToast('Match complete')
      })
      .catch((err) => {
        setToast(err instanceof Error ? err.message : 'Failed to end match')
      })
      .finally(() => setEndingMatch(false))
  }, [
    releaseLocalClock,
    homeScore,
    awayScore,
    matchStatus,
    matchIsTournamentKnockout,
    matchGoesToPks,
    finishGame,
    activeTeamSport,
    currentPeriod,
    totalPeriods,
  ])

  const handleTiedGamePenaltyShootout = useCallback(async () => {
    setEndingMatch(true)
    try {
      const clockSeconds = endWhistleSecondsRef.current ?? matchClockRef.current.get()
      await finishGame(clockSeconds, undefined, { enterPenaltyShootout: true })
      setTiedGameOpen(false)
      setToast('Tied regulation — starting penalty shootout')
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Failed to start penalty shootout')
    } finally {
      setEndingMatch(false)
    }
  }, [finishGame])

  const handleTiedGameExtraTime = useCallback(
    async (halfMinutes: number) => {
      setEndingMatch(true)
      try {
        const clockSeconds = endWhistleSecondsRef.current ?? matchClockRef.current.get()
        await finishGame(clockSeconds, undefined, {
          enterExtraTime: true,
          extraTimeHalfMinutes: halfMinutes,
        })
        setTiedGameOpen(false)
        setToast(`Extra time · ${halfMinutes} min halves — start when the referee is ready`)
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Failed to start extra time')
      } finally {
        setEndingMatch(false)
      }
    },
    [finishGame],
  )

  const extraTimeHalf = extraTimeHalfFromStatus(matchStatus)

  const handleStartExtraTime = useCallback(() => {
    const kickoffSeconds = resolvePeriodKickoffRemaining(matchClockRef.current.get(), halfLengthMinutes)
    if (kickoffSeconds !== matchClockRef.current.get()) setSeconds(kickoffSeconds)
    const stamped = stampAllOnField(players, kickoffSeconds)
    setPlayers(stamped)
    setPeriodClockStarted(true)
    claimLocalClock()
    noteLocalMatchMutation()
    const clockAnchor = beginPeriodClock()
    if (matchId) {
      persistMatchClock(matchId, kickoffSeconds)
      void updateMatchRecordSafe(kickoffSeconds, clockAnchor.periodStartTime)
    }
    const underwayToast = `${extraTimePeriodLabel(extraTimeHalf ?? 1)} underway · ${formatClock(kickoffSeconds)}`
    if (ENABLE_WAKE_LOCK) {
      void requestWakeLock().then((result) => {
        setToast(result.blockedByOs ? WAKE_LOCK_BLOCKED_TOAST : underwayToast)
      })
    } else {
      setToast(underwayToast)
    }

    async function updateMatchRecordSafe(clockSeconds: number, startTime: string | null) {
      if (!matchId) return
      syncMatchRecord(matchId, {
        period_clock_started: true,
        period_start_time: startTime,
        accumulated_seconds_before_pause: 0,
        clock_seconds: persistableClockSeconds(clockSeconds),
        status: extraTimeHalf === 2 ? MATCH_STATUS.extraTimeSecondHalf : MATCH_STATUS.extraTimeFirstHalf,
      })
    }
  }, [
    players,
    halfLengthMinutes,
    matchId,
    extraTimeHalf,
    setSeconds,
    setPlayers,
    setPeriodClockStarted,
    claimLocalClock,
    noteLocalMatchMutation,
    persistMatchClock,
    requestWakeLock,
    beginPeriodClock,
  ])

  const handleEndExtraTime = useCallback(() => {
    releaseLocalClock()
    if (extraTimeHalf === 1) {
      setEndingMatch(true)
      void finishGame(matchClockRef.current.get(), undefined, {
        advanceExtraTime: true,
        extraTimeHalfMinutes: halfLengthMinutes,
      })
        .then(() => {
          setToast('Extra time 2nd — start when the referee is ready')
        })
        .catch((err) => {
          setToast(err instanceof Error ? err.message : 'Failed to start extra time 2nd')
        })
        .finally(() => setEndingMatch(false))
      return
    }
    handleEndGame()
  }, [
    extraTimeHalf,
    releaseLocalClock,
    finishGame,
    halfLengthMinutes,
    handleEndGame,
  ])

  const handleBasketballPlay = useCallback(
    async (play: {
      play: 'points_2' | 'points_3' | 'ft_make' | 'ft_miss' | 'foul'
      side: 'us' | 'opponent'
      playerId: string | null
      assistPlayerId: string | null
      foulCountBefore: number
      isOnCourt: boolean
    }) => {
      if (!matchId) return { deduped: false }
      const delta = basketballPlusMinusDelta(play.play, play.side)
      const points = Math.abs(delta)
      const previousPlayers = players
      const previousHome = homeScore
      const previousAway = awayScore
      const nextHome = play.side === 'us' ? homeScore + points : homeScore
      const nextAway = play.side === 'opponent' ? awayScore + points : awayScore
      const foulOut =
        play.play === 'foul' && play.side === 'us' && play.foulCountBefore + 1 >= 5 && play.playerId
      let nextPlayers = delta === 0 ? players : applyPlusMinusDelta(players, delta)
      if (foulOut && play.playerId) {
        nextPlayers = play.isOnCourt
          ? applySubOut(nextPlayers, play.playerId, matchClockRef.current.get()).map((player) =>
              player.id === play.playerId ? { ...player, isSentOff: true } : player,
            )
          : nextPlayers.map((player) =>
              player.id === play.playerId
                ? { ...player, isSentOff: true, isOnField: false, subbedInAt: null }
                : player,
            )
      }
      const updated = play.playerId
        ? nextPlayers.find((player) => player.id === play.playerId)
        : undefined
      setHomeScore(nextHome)
      setAwayScore(nextAway)
      setPlayers(nextPlayers)
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const result = await runOptimisticSync(
        async () => {
          const response = await apiLogScoringPlay({
            matchId,
            play: play.play,
            side: play.side,
            playerId: play.playerId,
            assistPlayerId: play.assistPlayerId,
            timestamp: eventTimestamp,
            periodIndex: currentPeriod,
            homeScoreBefore: previousHome,
            awayScoreBefore: previousAway,
            onFieldPlayerIds: players
              .filter((player) => player.attending && player.isOnField)
              .map((player) => player.id),
            teamName: matchTeamName.trim() || 'Home',
            opponent: matchOpponent,
            teamSlug: activeTeamSlug,
            foulCountBefore: play.foulCountBefore,
            totalSecondsPlayed: updated?.totalSecondsPlayed,
            isOnCourt: play.isOnCourt,
          })
          assertMatchActionOk(response)
          if (response.deduped) {
            setHomeScore(response.homeScore)
            setAwayScore(response.awayScore)
            setPlayers(previousPlayers)
          } else if (foulOut) {
            setToast('Fouled out')
          }
          return response
        },
        {
          onRevert: () => {
            setHomeScore(previousHome)
            setAwayScore(previousAway)
            setPlayers(previousPlayers)
          },
          onErrorToast: () => setToast('Could not log that play'),
          label: 'basketball-play',
        },
      )
      return { deduped: !result || Boolean(result.deduped) }
    },
    [
      matchId,
      players,
      homeScore,
      awayScore,
      halfLengthMinutes,
      runOptimisticSync,
      currentPeriod,
      matchTeamName,
      matchOpponent,
      activeTeamSlug,
    ],
  )

  const handleStartFirstHalf = useCallback(() => {
    const assignments = livePitchRef.current?.getSlotAssignments()
    const labelOverrides = livePitchRef.current?.getSlotLabelOverrides()
    const kickoffPlayers =
      assignments && hasSlotAssignments(assignments)
        ? applyKickoffSlotLineup(
            players,
            assignments,
            activeFormation,
            labelOverrides,
            activeTeamFormat,
          )
        : players
    const kickoffSeconds = resolvePeriodKickoffRemaining(matchClockRef.current.get(), halfLengthMinutes)
    if (kickoffSeconds !== matchClockRef.current.get()) setSeconds(kickoffSeconds)
    const stamped = freezeFirstHalfStarters(stampAllOnField(kickoffPlayers, kickoffSeconds))
    setPlayers(stamped)
    setFirstHalfStarterIds(
      stamped.filter((player) => player.isFirstHalfStarter).map((player) => player.id),
    )
    setPeriodClockStarted(true)
    claimLocalClock()
    noteLocalMatchMutation()
    const clockAnchor = beginPeriodClock()
    pendingReadyPlayersRef.current = null

    const sidelineMap = buildSidelineNameMap(stamped.filter((p) => p.attending))
    const starters = stamped.filter((p) => p.attending && p.isOnField)

    if (matchId) {
      persistMatchClock(matchId, kickoffSeconds)
      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogPeriod({
              matchId,
              kind: 'start',
              period: currentPeriod,
              totalPeriods,
              clockSeconds: kickoffSeconds,
              periodStartTime: clockAnchor.periodStartTime ?? undefined,
              halfLengthMinutes,
              formation: activeFormation,
              teamName: matchTeamName.trim() || 'Home',
              opponent: matchOpponent,
              teamSlug: activeTeamSlug,
              insertStarterEvents: true,
              starters: starters.map((p) => ({
                playerId: p.id,
                label: formatPlayerLabel(p, sidelineMap),
                matchPosition: p.matchPosition,
                subbedInAt: p.subbedInAt,
                totalSecondsPlayed: p.totalSecondsPlayed,
              })),
              onFieldPlayers: [],
            }),
          )
        },
        {
          onRevert: () => {},
          onErrorToast: () => setToast('Could not sync period start — try again'),
          label: 'first-period-start',
        },
      )
    }

    const underwayToast = `${formatPeriodLong(currentPeriod, totalPeriods)} underway · ${formatClock(kickoffSeconds)}`
    if (ENABLE_WAKE_LOCK) {
      // Must run in this click handler — browsers require a user gesture for Wake Lock / NoSleep.
      void requestWakeLock().then((result) => {
        setToast(result.blockedByOs ? WAKE_LOCK_BLOCKED_TOAST : underwayToast)
      })
    } else {
      setToast(underwayToast)
    }
  }, [
    matchId,
    setSeconds,
    setPlayers,
    setFirstHalfStarterIds,
    setPeriodClockStarted,
    claimLocalClock,
    requestWakeLock,
    currentPeriod,
    totalPeriods,
    halfLengthMinutes,
    players,
    matchTeamName,
    matchOpponent,
    activeTeamSlug,
    activeFormation,
    activeTeamFormat,
    setToast,
    persistMatchClock,
    noteLocalMatchMutation,
    runOptimisticSync,
    beginPeriodClock,
  ])

  const handleEnterHalftime = useCallback(async () => {
    // Capture the whistle before releasing the clock. releaseLocalClock banks
    // elapsed time, but a follow-up snap used to rewrite remaining to a full
    // half and zero every open stint for players who did not start the next period.
    const whistleSeconds = matchClockRef.current.get()
    releaseLocalClock()
    const slotAssignments = livePitchRef.current?.getSlotAssignments()
    const slotLabelOverrides = livePitchRef.current?.getSlotLabelOverrides()
    const onFieldBefore = players
      .filter((p) => p.attending && p.isOnField)
      .map((p) => p.id)
    const endedPeriod = currentPeriod
    const endedFormation = activeFormation

    const nextPlayers = await enterIntermission(whistleSeconds, slotAssignments, slotLabelOverrides)
    const onFieldPlayers = onFieldBefore.map((playerId) => {
      const player = nextPlayers.find((p) => p.id === playerId)
      return {
        playerId,
        totalSecondsPlayed: player?.totalSecondsPlayed ?? 0,
      }
    })

    if (matchId) {
      await runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogPeriod({
              matchId,
              kind: 'end',
              period: endedPeriod,
              totalPeriods,
              clockSeconds: whistleSeconds,
              halfLengthMinutes,
              formation: endedFormation,
              teamName: matchTeamName.trim() || 'Home',
              opponent: matchOpponent,
              teamSlug: activeTeamSlug,
              homeScore,
              awayScore,
              insertStarterEvents: false,
              starters: [],
              onFieldPlayers,
            }),
          )
          // Period-end events only cover the pitch. Persist every player's banked
          // minutes so second-half subs keep their first-half totals in match_stats.
          await upsertMatchStats(matchId, nextPlayers)
        },
        {
          onRevert: () => {},
          onErrorToast: () => setToast('Could not sync period end — try again'),
          label: 'period-end',
        },
      )
    }

    const next = Math.min(totalPeriods, endedPeriod + 1)
    setToast(
      `${formatPeriodLong(endedPeriod, totalPeriods)} ended — set ${formatPeriodLong(next, totalPeriods)} lineup`,
    )
  }, [
    matchId,
    enterIntermission,
    releaseLocalClock,
    currentPeriod,
    totalPeriods,
    halfLengthMinutes,
    players,
    matchTeamName,
    matchOpponent,
    activeTeamSlug,
    activeFormation,
    homeScore,
    awayScore,
    setToast,
    runOptimisticSync,
  ])

  const requestEndPeriod = useCallback(() => {
    if (needsEarlyPeriodStopConfirmation(matchClockRef.current.get())) {
      setEarlyStopIntent('period')
      return
    }
    void handleEnterHalftime()
  }, [handleEnterHalftime])

  const requestEndGame = useCallback(() => {
    if (needsEarlyPeriodStopConfirmation(matchClockRef.current.get())) {
      setEarlyStopIntent('game')
      return
    }
    handleEndGame()
  }, [handleEndGame])

  const requestEndExtraTime = useCallback(() => {
    if (needsEarlyPeriodStopConfirmation(matchClockRef.current.get())) {
      setEarlyStopIntent('extra_time')
      return
    }
    handleEndExtraTime()
  }, [handleEndExtraTime])

  const confirmEarlyPeriodStop = useCallback(() => {
    const intent = earlyStopIntent
    setEarlyStopIntent(null)
    if (intent === 'period') void handleEnterHalftime()
    else if (intent === 'game') handleEndGame()
    else if (intent === 'extra_time') handleEndExtraTime()
  }, [earlyStopIntent, handleEnterHalftime, handleEndGame, handleEndExtraTime])

  const handleBeginSecondHalf = useCallback(async () => {
    if (!canBeginSecondHalf) return
    const assignments = hasSlotAssignments(halftimeAssignmentsRef.current)
      ? halftimeAssignmentsRef.current
      : hasSlotAssignments(halftimeSlotAssignments)
        ? halftimeSlotAssignments
        : undefined
    const labelOverrides = halftimeLabelOverridesRef.current
    const newClock = halfDurationSeconds(halfLengthMinutes)

    const wakePromise =
      ENABLE_WAKE_LOCK
        ? // Must run in this click handler — browsers require a user gesture for Wake Lock / NoSleep.
          requestWakeLock()
        : Promise.resolve({ active: false, blockedByOs: false, usedFallback: false })

    // Block live-sync hydrate until the period-start write lands — otherwise a
    // snapshot taken after period end (everyone benched) overwrites the kickoff.
    const started = await runOptimisticSync(
      async () => {
        const next = await beginNextPeriod(assignments, labelOverrides)
        if (matchId) {
          const sidelineMap = buildSidelineNameMap(
            players.filter((p) => p.attending).concat(next.starters),
          )
          assertMatchActionOk(
            await apiLogPeriod({
              matchId,
              kind: 'start',
              period: next.period,
              totalPeriods,
              clockSeconds: next.clockSeconds,
              periodStartTime: next.periodStartTime ?? undefined,
              halfLengthMinutes,
              formation: next.formation,
              periodCode: next.periodCode,
              teamName: matchTeamName.trim() || 'Home',
              opponent: matchOpponent,
              teamSlug: activeTeamSlug,
              insertStarterEvents: true,
              starters: next.starters.map((p) => ({
                playerId: p.id,
                label: formatPlayerLabel(p, sidelineMap),
                matchPosition: p.matchPosition,
                subbedInAt: p.subbedInAt,
                totalSecondsPlayed: p.totalSecondsPlayed,
              })),
              onFieldPlayers: [],
            }),
          )
          // Starters are patched above; persist banked minutes + 2nd-half flags for the bench too.
          await upsertMatchStats(matchId, next.players)
        }
        return next
      },
      {
        onRevert: () => {},
        onErrorToast: () => setToast('Could not sync period start — try again'),
        label: 'period-start',
      },
    )

    const wakeResult = await wakePromise
    if (!started) return
    const underwayToast = `${formatPeriodLong(started.period, totalPeriods)} underway · ${formatClock(newClock)}`
    setToast(wakeResult.blockedByOs ? WAKE_LOCK_BLOCKED_TOAST : underwayToast)
  }, [
    canBeginSecondHalf,
    halfLengthMinutes,
    beginNextPeriod,
    halftimeSlotAssignments,
    players,
    requestWakeLock,
    totalPeriods,
    matchId,
    activeTeamSlug,
    matchTeamName,
    matchOpponent,
    setToast,
    runOptimisticSync,
  ])

  const handleBeginOvertime = useCallback(async () => {
    setOvertimePending(false)
    const newClock = halfDurationSeconds(halfLengthMinutes)
    const wakePromise = ENABLE_WAKE_LOCK
      ? requestWakeLock()
      : Promise.resolve({ active: false, blockedByOs: false, usedFallback: false })
    const started = await runOptimisticSync(
      async () => {
        const next = await beginNextPeriod(undefined, undefined, { forcePeriodIndex: 5 })
        if (matchId) {
          const sidelineMap = buildSidelineNameMap(
            players.filter((player) => player.attending).concat(next.starters),
          )
          assertMatchActionOk(
            await apiLogPeriod({
              matchId,
              kind: 'start',
              period: next.period,
              totalPeriods,
              clockSeconds: next.clockSeconds,
              periodStartTime: next.periodStartTime ?? undefined,
              halfLengthMinutes,
              formation: '5v5',
              periodCode: 'OT',
              teamName: matchTeamName.trim() || 'Home',
              opponent: matchOpponent,
              teamSlug: activeTeamSlug,
              insertStarterEvents: true,
              starters: next.starters.map((player) => ({
                playerId: player.id,
                label: formatPlayerLabel(player, sidelineMap),
                matchPosition: player.matchPosition,
                subbedInAt: player.subbedInAt,
                totalSecondsPlayed: player.totalSecondsPlayed,
              })),
              onFieldPlayers: [],
            }),
          )
          await upsertMatchStats(matchId, next.players)
        }
        return next
      },
      {
        onRevert: () => {},
        onErrorToast: () => setToast('Could not start overtime — try again'),
        label: 'overtime-start',
      },
    )
    const wakeResult = await wakePromise
    if (!started) return
    setToast(
      wakeResult.blockedByOs
        ? WAKE_LOCK_BLOCKED_TOAST
        : `Overtime underway · ${formatClock(newClock)}`,
    )
  }, [
    halfLengthMinutes,
    requestWakeLock,
    runOptimisticSync,
    beginNextPeriod,
    matchId,
    players,
    totalPeriods,
    matchTeamName,
    matchOpponent,
    activeTeamSlug,
  ])

  const handleShareParentHub = useCallback(async () => {
    if (!activeTeamSlug) {
      setToast('Team Hub link is not ready yet')
      return
    }
    try {
      const result = await shareParentHubLink(activeTeamSlug, activeTeamName)
      setToast(result === 'shared' ? 'Team Hub shared' : 'Team Hub link copied')
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      setToast(err instanceof Error ? err.message : 'Could not share Team Hub link')
    }
  }, [activeTeamSlug, activeTeamName])

  const handleLoadLineupPreset = useCallback(
    (presetId: string) => {
      const preset = lineupPresets.find((p) => p.id === presetId)
      if (!preset) return
      try {
        applyLineupPreset(preset)
        setToast(`Loaded preset · ${preset.preset_name}`)
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Failed to load preset')
      }
    },
    [lineupPresets, applyLineupPreset],
  )

  const handleLoadHalftimePreset = useCallback(
    (presetId: string) => {
      const preset = lineupPresets.find((p) => p.id === presetId)
      if (!preset) return
      try {
        applyHalftimeLineupPreset(preset)
        setToast(`Loaded 2nd half preset · ${preset.preset_name}`)
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Failed to load preset')
      }
    },
    [lineupPresets, applyHalftimeLineupPreset],
  )

  const openEditPlayer = useCallback(
    (id: string) => {
      const player = masterRoster.find((p) => p.id === id)
      if (!player) return
      setEditDraft({
        id: player.id,
        firstName: player.firstName,
        lastName: player.lastName,
        number: player.number !== null ? String(player.number) : '',
        isGuest: player.isGuest,
        primaryPosition: player.primaryPosition as RosterProfilePosition,
        secondaryPosition: player.secondaryPosition as RosterProfilePosition,
      })
    },
    [masterRoster],
  )

  const savePlayerDraft = useCallback(async () => {
    if (!editDraft) return
    const firstName = editDraft.firstName.trim()
    const lastName = editDraft.lastName.trim()
    if (!firstName || !lastName) return

    const parsedJersey = parseJerseyNumber(editDraft.number)
    if (!parsedJersey.ok) {
      setToast(parsedJersey.error, 'error')
      return
    }
    const jersey = parsedJersey.value

    try {
      await updatePlayer(editDraft.id, {
        firstName,
        lastName,
        jersey,
        isGuest: editDraft.isGuest,
        primaryPosition: editDraft.primaryPosition,
        secondaryPosition: editDraft.secondaryPosition,
      })
      setEditDraft(null)
    } catch (err) {
      setToast(formatPlayerWriteError(err, 'Failed to save player'), 'error')
    }
  }, [editDraft, updatePlayer])

  const handleAddPlayer = useCallback(
    async (input: {
      firstName: string
      lastName: string
      jersey: number | null
      isGuest: boolean
      primaryPosition?: string
      secondaryPosition?: string
    }) => {
      try {
        await addPlayer(input)
        const jerseyLabel = input.jersey !== null ? `#${input.jersey} ` : ''
        setToast(`Added ${jerseyLabel}${formatPlayerFullName(input.firstName, input.lastName)}`)
      } catch (err) {
        setToast(formatPlayerWriteError(err), 'error')
        throw err
      }
    },
    [addPlayer],
  )

  const handleLiveFormationSwitch = useCallback(
    (nextFormationId: string, remap: FormationRemapResult) => {
      if (!matchId) return
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const previousFormationId = activeFormation
      const previousLabel = getFormationLabel(activeFormation)
      const nextLabel = getFormationLabel(nextFormationId)
      const previousPlayers = players

      setActiveFormation(nextFormationId)

      let nextPlayers = players
      if (remap.positionUpdates.length > 0 || remap.overflowPlayerIds.length > 0) {
        nextPlayers = players.map((player) => {
          const update = remap.positionUpdates.find((u) => u.playerId === player.id)
          return update ? { ...player, matchPosition: update.position } : player
        })
        for (const playerId of remap.overflowPlayerIds) {
          nextPlayers = applySubOut(nextPlayers, playerId, matchClockRef.current.get())
        }
        setPlayers(nextPlayers)
      }

      const overflowNote =
        remap.overflowPlayerIds.length > 0
          ? ` · ${remap.overflowPlayerIds.length} to bench`
          : ''
      setToast(`Formation · ${nextLabel}${overflowNote}`)

      if (!periodClockStarted) {
        pendingReadyPlayersRef.current = nextPlayers
        lockPreKickoffLineupDraft()
        return
      }

      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogFormation({
              matchId,
              kind: 'switch',
              timestamp: eventTimestamp,
              formation: nextFormationId,
              previousLabel,
              nextLabel,
              positionUpdates: remap.positionUpdates,
              overflowPlayers: remap.overflowPlayerIds.map((playerId) => {
                const player = nextPlayers.find((p) => p.id === playerId)
                return {
                  playerId,
                  totalSecondsPlayed: player?.totalSecondsPlayed ?? 0,
                }
              }),
            }),
          )
        },
        {
          label: 'handleLiveFormationSwitch',
          onRevert: () => {
            setActiveFormation(previousFormationId)
            setPlayers(previousPlayers)
          },
          onErrorToast: failToast('Could not save formation — try again'),
        },
      )
    },
    [
      matchId,
      halfLengthMinutes,
      activeFormation,
      players,
      periodClockStarted,
      setActiveFormation,
      setPlayers,
      runOptimisticSync,
      lockPreKickoffLineupDraft,
    ],
  )

  const handleLiveReassignPosition = useCallback(
    (updates: PositionReassignUpdate[]) => {
      if (!matchId || updates.length === 0) return
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const previousPlayers = players

      const nextPlayers = players.map((player) => {
        const update = updates.find((u) => u.playerId === player.id)
        return update ? { ...player, matchPosition: update.position } : player
      })
      setPlayers(nextPlayers)

      const labels = updates.map((u) => u.position).join(' · ')
      setToast(`Position · ${labels}`)

      if (!periodClockStarted) {
        pendingReadyPlayersRef.current = nextPlayers
        lockPreKickoffLineupDraft()
        return
      }

      const positionUpdates = updates.map((update) => {
        const previous =
          update.previousPosition ??
          previousPlayers.find((player) => player.id === update.playerId)?.matchPosition
        return {
          playerId: update.playerId,
          position: update.position,
          ...(previous ? { previousPosition: previous } : {}),
        }
      })

      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogFormation({
              matchId,
              kind: 'reassign',
              timestamp: eventTimestamp,
              formation: activeFormation,
              positionUpdates,
              overflowPlayers: [],
            }),
          )
        },
        {
          label: 'handleLiveReassignPosition',
          onRevert: () => setPlayers(previousPlayers),
          onErrorToast: failToast('Could not save positions — try again'),
        },
      )
    },
    [
      matchId,
      halfLengthMinutes,
      activeFormation,
      players,
      periodClockStarted,
      setPlayers,
      runOptimisticSync,
      lockPreKickoffLineupDraft,
    ],
  )

  const changePlayerAvailability = useCallback(
    (playerId: string, change: AvailabilityChange) => {
      if (!matchId) return
      const next = applyAvailabilityChange(players, playerId, change)
      if (!next) return
      const previousPlayers = players
      const player = next.find((entry) => entry.id === playerId)
      if (!player) return

      setPlayers(next)
      if (!change.attending) setHalftimeStarter(playerId, false)
      if (!periodClockStarted) {
        pendingReadyPlayersRef.current = next
        lockPreKickoffLineupDraft()
      }

      const sidelineMap = buildSidelineNameMap(next)
      const label = formatPlayerLabel(player, sidelineMap)
      if (change.attending) {
        setToast(`Bench · ${label}`)
      } else {
        const reason = absenceReasonLabel(change.reason)
        setToast(reason ? `Out · ${label} · ${reason}` : `Out · ${label}`)
      }

      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogAvailability({
              matchId,
              playerId,
              attending: change.attending,
              reason: change.attending ? null : change.reason,
              totalSecondsPlayed: change.attending ? undefined : player.totalSecondsPlayed,
            }),
          )
        },
        {
          label: 'changePlayerAvailability',
          quiet: true,
          onRevert: () => setPlayers(previousPlayers),
          onErrorToast: failToast('Could not update availability — try again'),
        },
      )
    },
    [
      matchId,
      players,
      periodClockStarted,
      setPlayers,
      setHalftimeStarter,
      lockPreKickoffLineupDraft,
      setToast,
      runOptimisticSync,
      failToast,
    ],
  )

  const handleLiveSubIn = useCallback(
    (benchId: string, tacticalPosition: string) => {
      if (!matchId) return
      const bench = players.find((p) => p.id === benchId)
      if (!bench || bench.isSentOff) return
      const onFieldCount = players.filter((p) => p.attending && p.isOnField).length
      if (onFieldCount >= maxFieldPlayers) return

      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const sidelineMap = buildSidelineNameMap(players.filter((p) => p.attending))
      const previousPlayers = players

      const next = applySubIn(players, benchId, matchClockRef.current.get()).map((p) =>
        p.id === benchId ? { ...p, matchPosition: tacticalPosition } : p,
      )
      const benchPlayer = next.find((p) => p.id === benchId)
      if (!benchPlayer) return

      setPlayers(next)
      const label = formatPlayerLabel(benchPlayer, sidelineMap)
      setToast(`Sub in · ${label}`)

      if (!periodClockStarted) {
        pendingReadyPlayersRef.current = next
        lockPreKickoffLineupDraft()
        return
      }

      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogSubstitution({
              matchId,
              kind: 'in',
              timestamp: eventTimestamp,
              formation: activeFormation,
              benchPlayerId: benchPlayer.id,
              tacticalPosition,
              benchSubbedInAt: benchPlayer.subbedInAt,
              benchPlayerLabel: label,
              currentPeriod,
              totalPeriods,
              teamSlug: activeTeamSlug,
            }),
          )
        },
        {
          label: 'handleLiveSubIn',
          quiet: true,
          onRevert: () => setPlayers(previousPlayers),
          onErrorToast: failToast('Could not save sub — try again'),
        },
      )
    },
    [
      matchId,
      players,
      halfLengthMinutes,
      activeFormation,
      maxFieldPlayers,
      periodClockStarted,
      setPlayers,
      currentPeriod,
      totalPeriods,
      activeTeamSlug,
      runOptimisticSync,
      setToast,
      lockPreKickoffLineupDraft,
    ],
  )

  const handleLiveSubOut = useCallback(
    (fieldId: string) => {
      if (!matchId) return
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const sidelineMap = buildSidelineNameMap(players.filter((p) => p.attending))
      const previousPlayers = players

      const next = applySubOut(players, fieldId, matchClockRef.current.get())
      const fieldPlayer = next.find((p) => p.id === fieldId)
      if (!fieldPlayer) return

      setPlayers(next)
      const label = formatPlayerLabel(fieldPlayer, sidelineMap)
      setToast(`Sub out · ${label}`)

      if (!periodClockStarted) {
        pendingReadyPlayersRef.current = next
        lockPreKickoffLineupDraft()
        return
      }

      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogSubstitution({
              matchId,
              kind: 'out',
              timestamp: eventTimestamp,
              formation: activeFormation,
              fieldPlayerId: fieldPlayer.id,
              fieldTotalSecondsPlayed: fieldPlayer.totalSecondsPlayed,
              fieldPlayerLabel: label,
              currentPeriod,
              totalPeriods,
              teamSlug: activeTeamSlug,
            }),
          )
        },
        {
          label: 'handleLiveSubOut',
          quiet: true,
          onRevert: () => setPlayers(previousPlayers),
          onErrorToast: failToast('Could not save sub — try again'),
        },
      )
    },
    [
      matchId,
      players,
      halfLengthMinutes,
      activeFormation,
      periodClockStarted,
      setPlayers,
      currentPeriod,
      totalPeriods,
      activeTeamSlug,
      runOptimisticSync,
      setToast,
      lockPreKickoffLineupDraft,
    ],
  )

  const handleLiveSwap = useCallback(
    (benchId: string, fieldId: string, tacticalPosition: string) => {
      if (!matchId) return
      const bench = players.find((p) => p.id === benchId)
      if (!bench || bench.isSentOff) return
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const sidelineMap = buildSidelineNameMap(players.filter((p) => p.attending))
      const previousPlayers = players

      const next = applySubstitution(players, benchId, fieldId, matchClockRef.current.get()).map((p) =>
        p.id === benchId ? { ...p, matchPosition: tacticalPosition } : p,
      )
      const benchPlayer = next.find((p) => p.id === benchId)
      const fieldPlayer = next.find((p) => p.id === fieldId)
      if (!benchPlayer || !fieldPlayer) return

      setPlayers(next)
      const onLabel = formatPlayerLabel(benchPlayer, sidelineMap)
      const offLabel = formatPlayerLabel(fieldPlayer, sidelineMap)
      setToast(`Sub · ${onLabel} for ${offLabel}`)

      if (!periodClockStarted) {
        pendingReadyPlayersRef.current = next
        lockPreKickoffLineupDraft()
        return
      }

      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogSubstitution({
              matchId,
              kind: 'swap',
              timestamp: eventTimestamp,
              formation: activeFormation,
              benchPlayerId: benchPlayer.id,
              fieldPlayerId: fieldPlayer.id,
              tacticalPosition,
              benchSubbedInAt: benchPlayer.subbedInAt,
              fieldTotalSecondsPlayed: fieldPlayer.totalSecondsPlayed,
              benchPlayerLabel: onLabel,
              fieldPlayerLabel: offLabel,
              currentPeriod,
              totalPeriods,
              teamSlug: activeTeamSlug,
            }),
          )
        },
        {
          label: 'handleLiveSwap',
          quiet: true,
          onRevert: () => setPlayers(previousPlayers),
          onErrorToast: failToast('Could not save sub — try again'),
        },
      )
    },
    [
      matchId,
      players,
      halfLengthMinutes,
      activeFormation,
      periodClockStarted,
      setPlayers,
      currentPeriod,
      totalPeriods,
      activeTeamSlug,
      runOptimisticSync,
      setToast,
      lockPreKickoffLineupDraft,
    ],
  )

  const closeGoalWizard = useCallback(() => {
    setGoalWizardOpen(false)
    setGoalWizardTeam('us')
    setGoalWizardStep('type')
    setGoalShotType(null)
    setGoalScorerId(null)
    setGoalFromCorner(null)
  }, [])

  const cornerPromptDue = useCallback(
    (side: 'home' | 'away', goalTimestamp: number) => {
      const corners = lastCornerElapsedRef.current
      if (corners.period !== currentPeriod) return false
      const cornerAt = side === 'home' ? corners.home : corners.away
      if (cornerAt == null) return false
      return isWithinCornerGoalPrompt(goalTimestamp, cornerAt)
    },
    [currentPeriod],
  )

  const openGoalWizard = useCallback(
    (team: GoalWizardTeam = 'us') => {
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const ask =
        cornersVisible && cornerPromptDue(team === 'us' ? 'home' : 'away', eventTimestamp)
      setGoalWizardTeam(team)
      setGoalShotType(null)
      setGoalScorerId(null)
      setGoalFromCorner(null)
      setGoalWizardStep(ask ? 'corner' : 'type')
      setGoalWizardOpen(true)
    },
    [cornersVisible, halfLengthMinutes, cornerPromptDue],
  )

  const openOpponentGoal = useCallback(() => {
    const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
    if (cornersVisible && cornerPromptDue('away', eventTimestamp)) {
      openGoalWizard('opponent')
      return
    }
    setGoalFromCorner(null)
    setOpponentGoalSheetOpen(true)
  }, [cornersVisible, halfLengthMinutes, cornerPromptDue, openGoalWizard])

  const handleConfirmCard = useCallback(
    (playerId: string, kind: 'yellow' | 'red') => {
      if (!matchId) return
      const player = players.find((p) => p.id === playerId)
      if (!player || player.isSentOff) {
        setCardWizardOpen(false)
        return
      }
      if (
        !shouldAcceptLiveEvent(liveEventDedupeKey(['card', matchId, playerId, kind]))
      ) {
        setToast('Already recorded')
        return
      }

      const sidelineMap = buildSidelineNameMap(players.filter((p) => p.attending))
      const label = formatPlayerLabel(player, sidelineMap)
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)

      const isSecondYellow = kind === 'yellow' && player.yellowCardCount >= 1
      if (isSecondYellow) {
        const confirmed = window.confirm(
          'Second Yellow. This results in a Red Card and the player will be sent off. Confirm?',
        )
        if (!confirmed) return
      }

      const issueRed = kind === 'red' || isSecondYellow
      const wasOnField = player.isOnField
      setCardWizardOpen(false)

      const previousPlayers = players
      let nextPlayers = players.map((p) => {
        if (p.id !== playerId) return p
        if (issueRed) {
          return {
            ...p,
            yellowCardCount: isSecondYellow
              ? Math.max(2, p.yellowCardCount + 1)
              : p.yellowCardCount,
            isSentOff: true,
          }
        }
        return { ...p, yellowCardCount: p.yellowCardCount + 1 }
      })

      if (issueRed) {
        if (wasOnField) {
          nextPlayers = applySubOut(nextPlayers, playerId, matchClockRef.current.get()).map((p) =>
            p.id === playerId ? { ...p, isSentOff: true } : p,
          )
        } else {
          nextPlayers = nextPlayers.map((p) =>
            p.id === playerId ? { ...p, isOnField: false, isSentOff: true } : p,
          )
        }
      }

      setPlayers(nextPlayers)
      if (issueRed) {
        setToast(
          isSecondYellow
            ? `2nd yellow → Red · ${label} sent off`
            : `Red card · ${label} sent off`,
        )
      } else {
        setToast(`Yellow card · ${label}`)
      }

      const updated = nextPlayers.find((p) => p.id === playerId)

      void runOptimisticSync(
        async () => {
          const result = await apiLogCard({
            matchId,
            playerId,
            kind,
            timestamp: eventTimestamp,
            formation: activeFormation,
            yellowCardCountBefore: player.yellowCardCount,
            isOnField: wasOnField,
            totalSecondsPlayed: updated?.totalSecondsPlayed,
            playerLabel: label,
            teamSlug: activeTeamSlug,
          })
          assertMatchActionOk(result)
          if (result.deduped) {
            setPlayers(previousPlayers)
          }
        },
        {
          label: 'handleConfirmCard',
          onRevert: () => setPlayers(previousPlayers),
          onErrorToast: failToast('Could not save card — try again'),
        },
      )
    },
    [
      matchId,
      players,
      halfLengthMinutes,
      activeFormation,
      setPlayers,
      activeTeamSlug,
      runOptimisticSync,
      setToast,
    ],
  )

  const logTeamShot = useCallback(
    (
      side: 'home' | 'away',
      options?: {
        silent?: boolean
        timestamp?: number
        /** When false, skip network (used when goal API already paired the shot). */
        persist?: boolean
        shotType?: ShotType | null
        playerId?: string | null
      },
    ) => {
      if (!matchId || !periodClockStarted) return
      if (
        options?.persist !== false &&
        !shouldAcceptLiveEvent(liveEventDedupeKey(['shot', matchId, side]))
      ) {
        return
      }
      const eventTimestamp =
        options?.timestamp ?? elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      if (side === 'home') {
        setHomeShots((n) => n + 1)
      } else {
        setAwayShots((n) => n + 1)
      }
      const taggedPlayer =
        options?.playerId != null ? players.find((player) => player.id === options.playerId) : null
      const playerBit = taggedPlayer
        ? formatPlayerLabel(
            taggedPlayer,
            buildSidelineNameMap(players.filter((player) => player.attending)),
          )
        : null
      const detail = [options?.shotType, playerBit].filter(Boolean).join(' · ')
      const sideLabel = side === 'home' ? 'Home' : 'Away'
      const shotToast = detail ? `Shot · ${sideLabel} · ${detail}` : `Shot · ${sideLabel}`
      if (options?.persist === false) {
        if (!options?.silent) {
          setToast(shotToast)
        }
        return
      }
      if (!options?.silent) {
        setToast(shotToast)
      }
      void runOptimisticSync(
        async () => {
          const result = await apiLogTeamEvent({
            matchId,
            side,
            eventKind: 'shot',
            timestamp: eventTimestamp,
            formation: activeFormation,
            pairAutoShot: false,
            playerId: side === 'home' ? (options?.playerId ?? null) : null,
            eventNotes: options?.shotType ?? null,
          })
          assertMatchActionOk(result)
          if (result.deduped) {
            if (side === 'home') setHomeShots((n) => Math.max(0, n - 1))
            else setAwayShots((n) => Math.max(0, n - 1))
          }
        },
        {
          label: 'logTeamShot',
          quiet: true,
          onRevert: () => {
            if (side === 'home') setHomeShots((n) => Math.max(0, n - 1))
            else setAwayShots((n) => Math.max(0, n - 1))
          },
          onErrorToast: failToast('Could not save shot — try again'),
        },
      )
    },
    [
      matchId,
      periodClockStarted,
      halfLengthMinutes,
      activeFormation,
      players,
      setHomeShots,
      setAwayShots,
      setToast,
      runOptimisticSync,
    ],
  )

  const applyRemovedGoal = useCallback(
    (result: {
      homeScore: number
      awayScore: number
      removedPairedShot: boolean
      side: 'home' | 'away'
      reason?: RemoveGoalReason
    }) => {
      setHomeScore(result.homeScore)
      setAwayScore(result.awayScore)

      if (result.removedPairedShot) {
        if (result.side === 'home') setHomeShots((n) => Math.max(0, n - 1))
        else setAwayShots((n) => Math.max(0, n - 1))
      }

      if (appMode === 'match' || appMode === 'halftime' || appMode === 'penalty_shootout') {
        setPlayers((prev) => applyPlusMinusDelta(prev, result.side === 'home' ? -1 : 1))
      }
    },
    [appMode, setHomeScore, setAwayScore, setHomeShots, setAwayShots, setPlayers],
  )

  const commitOpponentGoal = useCallback(
    (category?: OpponentGoalCategory | null, fromCorner?: boolean | null) => {
      if (!matchId) return
      if (!shouldAcceptLiveEvent(liveEventDedupeKey(['goal', matchId, 'away']), Date.now(), SERVER_LIVE_EVENT_DEDUPE_MS)) {
        setToast('Already recorded')
        return
      }

      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const opponentLabel = matchOpponent.trim() || 'Opponent'
      const onFieldPlayerIds = players
        .filter((p) => p.attending && p.isOnField)
        .map((p) => p.id)
      const homeBefore = homeScore
      const awayBefore = awayScore
      const ownGoal = category === 'Own Goal'

      setAwayScore((current) => current + 1)
      if (!ownGoal) {
        logTeamShot('away', {
          silent: true,
          timestamp: eventTimestamp,
          persist: false,
        })
      }
      setPlayers((prev) => applyPlusMinusDelta(prev, -1))
      const cornerYes = fromCorner === true
      setToast(
        [
          'Opponent goal',
          category,
          cornerYes ? 'from a corner' : null,
          `${opponentLabel} ${awayBefore + 1}`,
        ]
          .filter(Boolean)
          .join(' · '),
      )

      void runOptimisticSync(
        async () => {
          const result = await apiLogGoal({
            matchId,
            ourGoal: false,
            isPk: false,
            timestamp: eventTimestamp,
            formation: activeFormation,
            homeScoreBefore: homeBefore,
            awayScoreBefore: awayBefore,
            teamName: matchTeamName.trim() || 'Home',
            opponent: matchOpponent,
            teamSlug: activeTeamSlug,
            onFieldPlayerIds,
            pairAutoShot: !ownGoal,
            eventNotes: category ?? null,
            fromCorner: fromCorner ?? null,
          })
          assertMatchActionOk(result)
          setHomeScore(result.homeScore)
          setAwayScore(result.awayScore)
          if (result.deduped) {
            if (!ownGoal) setAwayShots((n) => Math.max(0, n - 1))
            setPlayers((prev) => applyPlusMinusDelta(prev, 1))
          }
        },
        {
          label: 'commitOpponentGoal',
          quiet: true,
          onRevert: () => {
            setAwayScore(awayBefore)
            if (!ownGoal) setAwayShots((n) => Math.max(0, n - 1))
            setPlayers((prev) => applyPlusMinusDelta(prev, 1))
          },
          onErrorToast: failToast('Could not save goal — try again'),
        },
      )
    },
    [
      matchId,
      halfLengthMinutes,
      activeFormation,
      matchOpponent,
      players,
      homeScore,
      awayScore,
      matchTeamName,
      activeTeamSlug,
      setHomeScore,
      setAwayScore,
      setAwayShots,
      setPlayers,
      logTeamShot,
      setToast,
      runOptimisticSync,
    ],
  )

  const commitTeamCorner = useCallback(
    (side: 'home' | 'away') => {
      if (!matchId || !periodClockStarted) return
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const corners = lastCornerElapsedRef.current
      if (corners.period !== currentPeriod) {
        corners.period = currentPeriod
        corners.home = null
        corners.away = null
      }
      if (side === 'home') corners.home = eventTimestamp
      else corners.away = eventTimestamp
      if (side === 'home') {
        setHomeCorners((n) => n + 1)
      } else {
        setAwayCorners((n) => n + 1)
      }
      setToast(side === 'home' ? 'Corner · Home' : 'Corner · Away')
      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogTeamEvent({
              matchId,
              side,
              eventKind: 'corner',
              timestamp: eventTimestamp,
              formation: activeFormation,
              pairAutoShot: false,
            }),
          )
        },
        {
          label: 'commitTeamCorner',
          quiet: true,
          onRevert: () => {
            if (side === 'home') setHomeCorners((n) => Math.max(0, n - 1))
            else setAwayCorners((n) => Math.max(0, n - 1))
          },
          onErrorToast: failToast('Could not save corner — try again'),
        },
      )
    },
    [
      matchId,
      periodClockStarted,
      halfLengthMinutes,
      activeFormation,
      setHomeCorners,
      setAwayCorners,
      setToast,
      runOptimisticSync,
      currentPeriod,
    ],
  )

  const commitTeamSave = useCallback(
    (
      side: 'home' | 'away',
      tag?: { shotType: ShotType | null; playerId: string | null },
    ) => {
      if (!matchId || !periodClockStarted) return
      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const shotType = tag?.shotType ?? null
      const gk = side === 'home' ? findActiveOnFieldGoalkeeper(players) : null
      const shooter =
        side === 'away' && tag?.playerId
          ? (players.find((player) => player.id === tag.playerId) ?? null)
          : null

      if (side === 'away') {
        setAwaySaves((n) => n + 1)
        const shooterBit = shooter
          ? formatPlayerLabel(
              shooter,
              buildSidelineNameMap(players.filter((player) => player.attending)),
            )
          : null
        const detail = [shotType, shooterBit].filter(Boolean).join(' · ')
        setToast(detail ? `Save · Away · ${detail}` : 'Save · Away')
      } else {
        setHomeSaves((n) => n + 1)
        if (gk) {
          const label = formatPlayerFullName(gk.firstName, gk.lastName)
          const who = `${gk.number != null ? `#${gk.number} ` : ''}${label}`
          setToast(shotType ? `Save · ${who} · ${shotType}` : `Save · ${who}`)
        } else {
          setToast(
            shotType ? `Save · Home · ${shotType}` : 'Save · Home (no GK on pitch)',
          )
        }
      }

      logTeamShot(side === 'away' ? 'home' : 'away', {
        silent: true,
        timestamp: eventTimestamp,
        persist: false,
      })

      void runOptimisticSync(
        async () => {
          assertMatchActionOk(
            await apiLogTeamEvent({
              matchId,
              side,
              eventKind: 'save',
              timestamp: eventTimestamp,
              formation: activeFormation,
              playerId: side === 'home' ? (gk?.id ?? null) : (shooter?.id ?? null),
              eventNotes: shotType,
              pairAutoShot: true,
            }),
          )
        },
        {
          label: 'commitTeamSave',
          quiet: true,
          onRevert: () => {
            if (side === 'away') {
              setAwaySaves((n) => Math.max(0, n - 1))
              setHomeShots((n) => Math.max(0, n - 1))
            } else {
              setHomeSaves((n) => Math.max(0, n - 1))
              setAwayShots((n) => Math.max(0, n - 1))
            }
          },
          onErrorToast: failToast('Could not save — try again'),
        },
      )
    },
    [
      matchId,
      periodClockStarted,
      halfLengthMinutes,
      activeFormation,
      players,
      setHomeSaves,
      setAwaySaves,
      setHomeShots,
      setAwayShots,
      setToast,
      logTeamShot,
      runOptimisticSync,
    ],
  )

  const openShotSaveTag = useCallback(
    (kind: ShotSaveTagKind, side: ShotSaveTagSide) => {
      if (!matchId || !periodClockStarted) return
      setShotSaveTag({ kind, side, step: 'type', shotType: null })
    },
    [matchId, periodClockStarted],
  )

  const closeShotSaveTag = useCallback(() => {
    if (shotSaveTag?.step === 'player' && shotSaveTag.shotType) {
      const { kind, side, shotType } = shotSaveTag
      setShotSaveTag(null)
      if (kind === 'shot') logTeamShot(side, { shotType, playerId: null })
      else commitTeamSave(side, { shotType, playerId: null })
      return
    }
    setShotSaveTag(null)
  }, [shotSaveTag, logTeamShot, commitTeamSave])

  const handleSelectShotType = useCallback(
    (shotType: ShotType) => {
      if (!shotSaveTag) return
      const askForShooter =
        (shotSaveTag.kind === 'shot' && shotSaveTag.side === 'home') ||
        (shotSaveTag.kind === 'save' && shotSaveTag.side === 'away')
      if (!askForShooter) {
        const { kind, side } = shotSaveTag
        setShotSaveTag(null)
        if (kind === 'shot') logTeamShot(side, { shotType, playerId: null })
        else commitTeamSave(side, { shotType, playerId: null })
        return
      }
      setShotSaveTag({ ...shotSaveTag, step: 'player', shotType })
    },
    [shotSaveTag, logTeamShot, commitTeamSave],
  )

  const handleDontTagShotSave = useCallback(() => {
    if (!shotSaveTag) return
    const { kind, side, step, shotType } = shotSaveTag
    setShotSaveTag(null)
    if (step === 'type') {
      if (kind === 'shot') logTeamShot(side)
      else commitTeamSave(side, { shotType: null, playerId: null })
      return
    }
    if (kind === 'shot') logTeamShot(side, { shotType, playerId: null })
    else commitTeamSave(side, { shotType, playerId: null })
  }, [shotSaveTag, logTeamShot, commitTeamSave])

  const handleSelectShotSavePlayer = useCallback(
    (playerId: string) => {
      if (!shotSaveTag?.shotType) return
      const { kind, side, shotType } = shotSaveTag
      setShotSaveTag(null)
      if (kind === 'shot') logTeamShot(side, { shotType, playerId })
      else commitTeamSave(side, { shotType, playerId })
    },
    [shotSaveTag, logTeamShot, commitTeamSave],
  )

  const commitOurGoal = useCallback(
    (
      scorerId: string | null,
      assistPlayerId: string | null,
      shotType: GoalType | null,
      fromCorner: boolean | null,
    ) => {
      if (!matchId) return

      const isPk = shotType === 'PK'
      const ownGoal = shotType === 'Own Goal'
      const scorer = !ownGoal && scorerId ? players.find((p) => p.id === scorerId) : null
      if (!ownGoal && scorerId && !scorer) return
      if (assistPlayerId && assistPlayerId === scorerId) return
      if (!shouldAcceptLiveEvent(liveEventDedupeKey(['goal', matchId, 'home']), Date.now(), SERVER_LIVE_EVENT_DEDUPE_MS)) {
        setToast('Already recorded')
        closeGoalWizard()
        return
      }

      const eventTimestamp = elapsedInHalf(matchClockRef.current.get(), halfLengthMinutes)
      const assistPlayer =
        scorer && !isPk && !ownGoal && assistPlayerId
          ? players.find((p) => p.id === assistPlayerId)
          : null
      const sidelineMap = buildSidelineNameMap(players.filter((p) => p.attending))
      const scorerLabel = scorer ? formatPlayerLabel(scorer, sidelineMap) : null
      const assistLabel = assistPlayer ? formatPlayerLabel(assistPlayer, sidelineMap) : null
      const detail = [scorerLabel, shotType, assistLabel ? `assist ${assistLabel}` : null]
        .filter(Boolean)
        .join(' · ')
      const onFieldPlayerIds = players
        .filter((p) => p.attending && p.isOnField)
        .map((p) => p.id)
      const homeBefore = homeScore
      const awayBefore = awayScore

      setHomeScore((s) => s + 1)
      if (!ownGoal) {
        logTeamShot('home', {
          silent: true,
          timestamp: eventTimestamp,
          persist: false,
          shotType,
          playerId: scorerId,
        })
      }
      setPlayers((prev) => applyPlusMinusDelta(prev, 1))
      const cornerYes = fromCorner === true
      const goalDetail = [detail, cornerYes ? 'from a corner' : null].filter(Boolean).join(' · ')
      setToast(goalDetail ? `Goal · ${goalDetail}` : 'Goal')
      closeGoalWizard()

      void runOptimisticSync(
        async () => {
          const result = await apiLogGoal({
            matchId,
            ourGoal: true,
            isPk,
            scorerId: ownGoal ? null : scorerId,
            assistPlayerId: scorer && !isPk && !ownGoal ? assistPlayerId : null,
            scorerLabel: scorerLabel ?? undefined,
            assistLabel,
            timestamp: eventTimestamp,
            formation: activeFormation,
            homeScoreBefore: homeBefore,
            awayScoreBefore: awayBefore,
            teamName: matchTeamName.trim() || 'Home',
            opponent: matchOpponent,
            teamSlug: activeTeamSlug,
            onFieldPlayerIds,
            pairAutoShot: !ownGoal,
            eventNotes: shotType,
            fromCorner,
          })
          assertMatchActionOk(result)
          setHomeScore(result.homeScore)
          setAwayScore(result.awayScore)
          if (result.deduped) {
            if (!ownGoal) setHomeShots((n) => Math.max(0, n - 1))
            setPlayers((prev) => applyPlusMinusDelta(prev, -1))
          }
        },
        {
          label: 'commitOurGoal',
          quiet: true,
          onRevert: () => {
            setHomeScore(homeBefore)
            if (!ownGoal) setHomeShots((n) => Math.max(0, n - 1))
            setPlayers((prev) => applyPlusMinusDelta(prev, -1))
          },
          onErrorToast: failToast('Could not save goal — try again'),
        },
      )
    },
    [
      matchId,
      players,
      halfLengthMinutes,
      activeFormation,
      setHomeScore,
      setAwayScore,
      setHomeShots,
      setPlayers,
      closeGoalWizard,
      matchTeamName,
      matchOpponent,
      homeScore,
      awayScore,
      activeTeamSlug,
      logTeamShot,
      setToast,
      runOptimisticSync,
    ],
  )

  const handleSelectCorner = useCallback(
    (fromCorner: boolean) => {
      setGoalFromCorner(fromCorner)
      if (goalWizardTeam === 'opponent') {
        setGoalWizardOpen(false)
        setGoalWizardStep('type')
        setOpponentGoalSheetOpen(true)
        return
      }
      setGoalWizardStep('type')
    },
    [goalWizardTeam],
  )

  const handleSelectGoalType = useCallback(
    (shotType: GoalType) => {
      setGoalShotType(shotType)
      if (shotType === 'Own Goal') {
        commitOurGoal(null, null, shotType, goalFromCorner)
        return
      }
      setGoalWizardStep('scorer')
    },
    [goalFromCorner, commitOurGoal],
  )

  const handleDontTagGoal = useCallback(() => {
    if (goalWizardTeam === 'opponent') {
      closeGoalWizard()
      commitOpponentGoal(null, goalWizardStep === 'corner' ? null : goalFromCorner)
      return
    }
    if (goalWizardStep === 'type' || goalWizardStep === 'corner') {
      commitOurGoal(null, null, null, goalWizardStep === 'corner' ? null : goalFromCorner)
      return
    }
    commitOurGoal(null, null, goalShotType, goalFromCorner)
  }, [
    goalWizardTeam,
    goalWizardStep,
    goalShotType,
    goalFromCorner,
    commitOurGoal,
    commitOpponentGoal,
    closeGoalWizard,
  ])

  const closeGoalWizardFromSheet = useCallback(() => {
    const commit = goalWizardCloseCommit({
      team: goalWizardTeam,
      step: goalWizardStep,
      shotType: goalShotType,
      scorerId: goalScorerId,
      fromCorner: goalFromCorner,
    })
    if (commit.kind === 'opponent') {
      closeGoalWizard()
      commitOpponentGoal(null, commit.fromCorner)
      return
    }
    commitOurGoal(
      commit.scorerId,
      commit.assistPlayerId,
      commit.shotType,
      commit.fromCorner,
    )
  }, [
    goalWizardTeam,
    goalWizardStep,
    goalShotType,
    goalScorerId,
    goalFromCorner,
    commitOurGoal,
    commitOpponentGoal,
    closeGoalWizard,
  ])

  const handleOpponentGoalCategory = useCallback(
    (category?: OpponentGoalCategory | null) => {
      setOpponentGoalSheetOpen(false)
      commitOpponentGoal(category, goalFromCorner)
      setGoalFromCorner(null)
    },
    [commitOpponentGoal, goalFromCorner],
  )

  const handleSelectGoalScorer = useCallback(
    (player: MatchPlayer) => {
      setGoalScorerId(player.id)
      if (goalShotType === 'PK') {
        commitOurGoal(player.id, null, goalShotType, goalFromCorner)
        return
      }
      setGoalWizardStep('assist')
    },
    [goalShotType, goalFromCorner, commitOurGoal],
  )

  const handleCompleteGoal = useCallback(
    (assistPlayerId: string | null) => {
      if (!goalScorerId) return
      commitOurGoal(goalScorerId, assistPlayerId, goalShotType, goalFromCorner)
    },
    [goalScorerId, goalShotType, goalFromCorner, commitOurGoal],
  )

  const handlePkGkPlayerChange = useCallback(
    (playerId: string | null) => {
      setPkGkPlayerId(playerId)
      if (matchId) {
        syncMatchRecord(matchId, { pk_gk_player_id: playerId })
      }
    },
    [matchId, setPkGkPlayerId],
  )

  const handleRecordPkAttempt = useCallback(
    async (input: {
      round: number
      team: 'us' | 'opponent'
      result: 'make' | 'miss'
      playerId: string | null
    }) => {
      if (!matchId) return
      const prevHome = homePkScore
      const prevAway = awayPkScore
      const nextHome =
        input.team === 'us' && input.result === 'make' ? homePkScore + 1 : homePkScore
      const nextAway =
        input.team === 'opponent' && input.result === 'make' ? awayPkScore + 1 : awayPkScore
      if (input.team === 'us' && input.result === 'make') setHomePkScore(nextHome)
      if (input.team === 'opponent' && input.result === 'make') setAwayPkScore(nextAway)

      const saved = await runOptimisticSync(
        async () => {
          const result = await apiLogPkAttempt({
            matchId,
            round: input.round,
            team: input.team,
            result: input.result,
            playerId: input.playerId,
            formation: matchFormations.second,
            homePkScoreBefore: prevHome,
            awayPkScoreBefore: prevAway,
          })
          assertMatchActionOk(result)
          return result
        },
        {
          label: 'handleRecordPkAttempt',
          onRevert: () => {
            setHomePkScore(prevHome)
            setAwayPkScore(prevAway)
          },
          onErrorToast: failToast('Could not save PK attempt — try again'),
        },
      )
      if (saved === null) {
        throw new Error('Failed to log PK attempt')
      }
      return { eventId: saved.eventId }
    },
    [
      matchId,
      homePkScore,
      awayPkScore,
      matchFormations.second,
      runOptimisticSync,
      setHomePkScore,
      setAwayPkScore,
      setToast,
    ],
  )

  const handleUpdatePkAttempt = useCallback(
    async (input: {
      round: number
      team: 'us' | 'opponent'
      action: 'swap' | 'clear'
      eventId: string | null
      previousResult: 'make' | 'miss'
      playerId: string | null
    }) => {
      if (!matchId) return
      const prevHome = homePkScore
      const prevAway = awayPkScore
      let nextHome = homePkScore
      let nextAway = awayPkScore
      if (input.action === 'clear') {
        if (input.team === 'us' && input.previousResult === 'make') nextHome = Math.max(0, homePkScore - 1)
        if (input.team === 'opponent' && input.previousResult === 'make') {
          nextAway = Math.max(0, awayPkScore - 1)
        }
      } else if (input.previousResult === 'make') {
        if (input.team === 'us') nextHome = Math.max(0, homePkScore - 1)
        if (input.team === 'opponent') nextAway = Math.max(0, awayPkScore - 1)
      } else {
        if (input.team === 'us') nextHome = homePkScore + 1
        if (input.team === 'opponent') nextAway = awayPkScore + 1
      }
      setHomePkScore(nextHome)
      setAwayPkScore(nextAway)

      const saved = await runOptimisticSync(
        async () => {
          const result = await apiUpdatePkAttempt({
            matchId,
            action: input.action,
            eventId: input.eventId ?? undefined,
            round: input.round,
            team: input.team,
            homePkScoreBefore: prevHome,
            awayPkScoreBefore: prevAway,
          })
          assertMatchActionOk(result)
          setHomePkScore(result.homePkScore)
          setAwayPkScore(result.awayPkScore)
        },
        {
          label: 'handleUpdatePkAttempt',
          onRevert: () => {
            setHomePkScore(prevHome)
            setAwayPkScore(prevAway)
          },
          onErrorToast: failToast('Could not update PK attempt — try again'),
        },
      )
      if (saved === null) {
        throw new Error('Failed to update PK attempt')
      }
    },
    [
      matchId,
      homePkScore,
      awayPkScore,
      runOptimisticSync,
      setHomePkScore,
      setAwayPkScore,
    ],
  )

  const handleShareStatTracker = useCallback(async () => {
    if (!matchId) return

    try {
      const token = await ensureStatTrackerToken(matchId)
      const url = buildStatTrackerUrl(matchId, token)
      const preferNativeShare =
        typeof navigator.share === 'function' &&
        (window.matchMedia('(pointer: coarse)').matches ||
          /iPhone|iPad|iPod|Android/i.test(navigator.userAgent))

      if (preferNativeShare) {
        await navigator.share({
          title: 'Sideline Stat Tracker',
          text: 'Tap to log player stats during the match.',
          url,
        })
        setToast(`Stat tracker link shared (${window.location.host})`)
        return
      }

      await navigator.clipboard.writeText(url)
      setToast(`Stat tracker link copied — open on ${window.location.host}`)

      if (import.meta.env.DEV) {
        window.open(url, '_blank', 'noopener,noreferrer')
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return
      setToast(err instanceof Error ? err.message : 'Failed to create stat tracker link')
    }
  }, [matchId, setToast])

  function renderScreen(): ReactNode {
  if (loading) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <p className="text-sm font-semibold text-muted-foreground">Loading from Supabase…</p>
      </main>
    )
  }

  if (loadError) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-xl border border-danger/40 bg-card p-6 text-center">
          <p className="font-bold text-danger">Failed to connect</p>
          <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
        </div>
      </main>
    )
  }

  if (unknownRouteTeamId) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-xl border border-border bg-card p-6 text-center">
          <p className="font-display text-xl font-bold uppercase tracking-wide text-foreground">
            Team not found
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            This team doesn’t exist or you don’t have access to it.
          </p>
          <button
            type="button"
            onClick={() => {
              if (fallbackTeamId) replaceApp(coachTeamPath(fallbackTeamId))
              else replaceApp(COACH_APP_PATH)
            }}
            className="mt-5 min-h-11 rounded-xl bg-athletic px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-athletic-foreground"
          >
            Back to teams
          </button>
        </div>
      </main>
    )
  }

  if (unknownRouteMatchId) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-xl border border-border bg-card p-6 text-center">
          <p className="font-display text-xl font-bold uppercase tracking-wide text-foreground">
            Match not found
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            This match doesn’t exist or you don’t have access to it.
          </p>
          <button
            type="button"
            onClick={() => {
              if (activeTeamId) replaceApp(coachTeamPath(activeTeamId))
              else if (fallbackTeamId) replaceApp(coachTeamPath(fallbackTeamId))
              else replaceApp(COACH_APP_PATH)
            }}
            className="mt-5 min-h-11 rounded-xl bg-athletic px-4 py-2.5 text-sm font-bold uppercase tracking-wide text-athletic-foreground"
          >
            Back to team
          </button>
        </div>
      </main>
    )
  }

  if (appMode === 'home') {
    const matchLabel =
      matchId && matchTeamName
        ? `${matchTeamName}${matchOpponent ? ` vs ${matchOpponent}` : ''}`
        : undefined
    const visiblePendingReviewMatches = hasPendingRecap
      ? pendingReviewMatches.filter((match) => match.id !== matchId)
      : pendingReviewMatches

    return (
      <HomeScreen
        teams={seasonTeams.map((team) => ({
          id: team.id,
          name: formatTeamDisplayName(team.name, team.age_group),
        }))}
        activeTeamId={activeTeamId}
        onTeamChange={setActiveTeamId}
        hasActiveMatch={hasLiveMatch}
        activeMatchLabel={matchLabel}
        hasPendingRecap={hasPendingRecap}
        pendingRecapLabel={matchLabel}
        onCompleteMatchRecap={() => setAppMode('recap')}
        pendingReviewMatches={visiblePendingReviewMatches}
        onOpenPendingReview={(id) => void handleOpenPendingReview(id)}
        scheduledMatches={scheduledMatches}
        scheduledLoading={scheduledLoading}
        onScheduleNewGame={() => {
          setupAssignmentsRef.current = null
          setupLabelOverridesRef.current = null
          clearEditingScheduledMatch()
          setAppMode('match_setup')
        }}
        onStartLiveMatch={(id) => void handleStartLiveScheduledMatch(id)}
        startingLiveMatchId={startingLiveMatchId}
        onEditScheduledMatch={(id) => void handleEditScheduledMatch(id)}
        openingScheduledEditId={openingScheduledEditId}
        onTeamManagement={() => setAppMode('team')}
        onTacticBoard={() => setMenuTacticOpen(true)}
        onReporting={() => {
          setReportingTab('matches')
          setAppMode('reporting')
        }}
        onViewRecaps={() => setAppMode('recap_history')}
        onResumeMatch={() => {
          void resumeLiveMatchScreen()
        }}
        onOpenBasketball={() => {
          if (activeTeamSport !== 'basketball') {
            soccerTeamBeforeBasketballRef.current = activeTeamId
          }
          setAppMode('basketball')
        }}
      />
    )
  }

  if (appMode === 'basketball') {
    const selectedBasketball =
      basketballTeams.some((team) => team.id === activeTeamId) ? activeTeamId : null
    const leaveBasketball = () => {
      const restore = soccerTeamBeforeBasketballRef.current
      setAppMode('home')
      if (restore && seasonTeams.some((team) => team.id === restore)) {
        setActiveTeamId(restore)
        return
      }
      if (!seasonTeams.some((team) => team.id === activeTeamId)) {
        const next = seasonTeams.find((team) => team.active_status !== false) ?? seasonTeams[0]
        if (next) setActiveTeamId(next.id)
      }
    }
    return (
      <BasketballHome
        teams={basketballTeams.map((team) => ({ id: team.id, name: team.name }))}
        activeTeamId={selectedBasketball}
        roster={
          selectedBasketball
            ? masterRoster.filter((player) => player.teamId === selectedBasketball)
            : []
        }
        rosterLoading={rosterLoading && Boolean(selectedBasketball)}
        hasLiveMatch={hasLiveMatch && activeTeamSport === 'basketball'}
        onSelectTeam={setActiveTeamId}
        onCreateTeam={async (name) => {
          await createTeam({ name, ageGroup: 'U13', sport: 'basketball' })
        }}
        onAddPlayer={async (input) => {
          await addPlayer({ ...input, isGuest: false })
        }}
        onRemovePlayer={async (playerId) => {
          if (!activeSeason || !activeTeamId) throw new Error('Select a team first')
          await removePlayerFromSeasonRoster(activeSeason.id, activeTeamId, playerId)
          await setPlayerActive(playerId, false)
        }}
        onStartGame={() => setAppMode('match_setup')}
        onResumeMatch={() => {
          void resumeLiveMatchScreen()
        }}
        onOpenMatchRecap={(id) => void handleOpenMatchRecap(id, 'basketball')}
        onBack={leaveBasketball}
        onToast={setToast}
      />
    )
  }

  if (appMode === 'club_admin') {
    if (!canAccessClubAdmin) {
      return null
    }

    return (
      <ClubAdminScreen
        teams={teams
          .filter((team) => !isBasketballTeam(team))
          .map((team) => ({
            id: team.id,
            name: team.name,
            ageGroup: team.age_group,
            activeStatus: team.active_status !== false,
          }))}
        reportTeams={teams.filter((team) => !isBasketballTeam(team))}
        seasons={seasons}
        activeSeasonId={activeSeason?.id ?? null}
        activeSeason={activeSeason}
        currentUserId={user?.id ?? null}
        onCreateTeam={async (input) => createTeam(input)}
        onUpdateTeam={async (teamId, input) => updateTeamProfile(teamId, input)}
        onArchiveTeam={async (teamId) => {
          await setTeamActive(teamId, false)
        }}
        onRestoreTeam={async (teamId) => {
          await setTeamActive(teamId, true)
        }}
        onCreateSeason={async (input) => createSeasonRecord(input)}
        onUpdateSeason={async (seasonId, input) => updateSeasonRecord(seasonId, input)}
        onSeasonHasMatches={seasonHasMatches}
        onActivateSeason={async (seasonId) => activateSeason(seasonId)}
        onArchiveSeason={async (seasonId) => archiveSeasonRecord(seasonId)}
        onCreatePoolPlayer={async (input) => createPoolPlayer(input)}
        onAssignPoolPlayer={async (input) => assignPlayerToSeasonRoster(input)}
        loadAgeGroupPool={(ageGroup, options) =>
          fetchAgeGroupPoolPlayers(ageGroup, { ...options, clubId: currentClubId })
        }
        onSetPlayerActive={async (playerId, active) => {
          await setPlayerActive(playerId, active)
        }}
        clubId={currentClubId ?? ''}
        clubName={currentClubName || 'Club'}
        onBackToHome={() => setAppMode('home')}
        onToast={setToast}
      />
    )
  }

  if (appMode === 'platform_admin') {
    if (!canAccessPlatformAdmin) {
      return null
    }

    return (
      <PlatformAdminScreen
        onBackToHome={() => setAppMode('home')}
        onToast={setToast}
        onOpenClub={(clubId) => {
          setCurrentClubId(clubId)
          setAppMode('home')
        }}
        onClubsChanged={() => {
          void refreshRole()
        }}
      />
    )
  }

  if (appMode === 'match_setup') {
    if (!activeTeamId) return null

    if (activeTeamSport === 'basketball') {
      return (
        <BasketballMatchSetup
          roster={masterRoster}
          opponent={opponent}
          onOpponentChange={setOpponent}
          matchDate={matchDate}
          onMatchDateChange={setMatchDate}
          matchTime={matchTime}
          onMatchTimeChange={setMatchTime}
          locationType={locationType}
          onLocationTypeChange={setLocationType}
          quarterMinutes={halfLengthMinutes}
          onQuarterMinutesChange={setHalfLengthMinutes}
          isTest={isTestMatch}
          onIsTestChange={setIsTestMatch}
          busy={false}
          onBack={() => setAppMode('basketball')}
          onStart={async ({ attending, absent, starterIds, positions }) => {
            const team = teams.find((entry) => entry.id === activeTeamId)
            if (!team) return
            try {
              await beginMatch({
                teamId: activeTeamId,
                teamName: team.name,
                coachName: setupCoachName.trim() || activeTeamPrimaryCoachName,
                opponent,
                locationType,
                tournamentGame: false,
                isTest: isTestMatch,
                halfLength: halfLengthMinutes,
                totalPeriods: 4,
                matchDate,
                matchTime,
                attendingPlayers: attending,
                absentPlayers: absent,
                firstHalfStarterIds: starterIds,
                matchPositions: positions,
                firstHalfFormation: '5v5',
                gkPlaysFullHalf: false,
              })
            } catch (err) {
              setToast(err instanceof Error ? err.message : 'Failed to start game')
            }
          }}
        />
      )
    }

    return (
      <>
        <MatchSetupPage
          activeTeamId={activeTeamId}
          activeTeamName={activeTeamName}
          activeTeamFormat={activeTeamFormat}
          teamSwitcher={screenTeamSwitcher}
          coachName={setupCoachName}
          onCoachNameChange={setSetupCoachName}
          teamHeadCoaches={teamCoachingStaff.headCoaches}
          teamAssistants={teamCoachingStaff.assistants}
          allCoachNames={allCoachNames}
          rosterLoading={rosterLoading}
          suggestedJersey={suggestedJersey}
          onAddPlayer={handleAddPlayer}
          opponent={opponent}
          onOpponentChange={setOpponent}
          matchDate={matchDate}
          onMatchDateChange={setMatchDate}
          matchTime={matchTime}
          onMatchTimeChange={setMatchTime}
          locationType={locationType}
          onLocationTypeChange={setLocationType}
          tournamentGame={tournamentGame}
          onTournamentGameChange={(value) => {
            setTournamentGame(value)
            if (!value) {
              setGoesToPks(false)
              setIsTournamentKnockout(false)
            }
          }}
          isTestMatch={isTestMatch}
          onIsTestMatchChange={setIsTestMatch}
          goesToPks={goesToPks}
          onGoesToPksChange={setGoesToPks}
          isTournamentKnockout={isTournamentKnockout}
          onIsTournamentKnockoutChange={setIsTournamentKnockout}
          totalPeriods={totalPeriods}
          onTotalPeriodsChange={(value) => {
            if (
              !supportsThreePeriodFormat({
                ageGroup: activeTeamAgeGroup,
                teamFormat: activeTeamFormat,
                venue: activeSeason?.venue,
              })
            ) {
              return
            }
            setTotalPeriods(value)
            const options = periodLengthOptions(value)
            if (!(options as readonly number[]).includes(halfLengthMinutes)) {
              setHalfLengthMinutes(defaultPeriodLengthMinutes(value))
            }
          }}
          allowThreePeriods={supportsThreePeriodFormat({
            ageGroup: activeTeamAgeGroup,
            teamFormat: activeTeamFormat,
            venue: activeSeason?.venue,
          })}
          halfLengthMinutes={halfLengthMinutes}
          halfLengthStep={cornersVisible ? undefined : INDOOR_HALF_LENGTH_STEP_MINUTES}
          onHalfLengthChange={setHalfLengthMinutes}
          gkPlaysFullHalf={gkPlaysFullHalf}
          onGkPlaysFullHalfChange={setGkPlaysFullHalf}
          subFrequency={subFrequency}
          onSubFrequencyChange={setSubFrequency}
          onSetupSubIntervalMinutesChange={setSetupSubIntervalMinutes}
          masterRoster={masterRoster}
          setupLineup={setupLineup}
          firstHalfFormation={resolveFormationIdForFormat(
            matchFormations.first,
            activeTeamFormat,
          )}
          onSetFirstHalfFormation={setFirstHalfFormation}
          onSetAttending={setPlayerAttending}
          onSetStartFirstHalf={setStartFirstHalf}
          onSetMatchPosition={setSetupMatchPosition}
          onEditPlayer={openEditPlayer}
          onScheduleMatch={() => void handleScheduleMatch()}
          onStartLiveNow={() => void handleStartMatch()}
          canStartMatch={canStartMatch && !startingMatch && !schedulingMatch}
          startMatchBlockReason={
            schedulingMatch
              ? 'Saving scheduled match…'
              : startingMatch
                ? 'Getting ready…'
                : startMatchBlockReason
          }
          schedulingMatch={schedulingMatch}
          startingMatch={startingMatch}
          attendingCount={attendingCount}
          lineupPresets={lineupPresets}
          onLoadLineupPreset={handleLoadLineupPreset}
          onBackToHome={() => setAppMode('home')}
          onShareParentHub={ENABLE_PARENT_HUB ? () => void handleShareParentHub() : undefined}
          parentHubUrl={
            ENABLE_PARENT_HUB && activeTeamSlug ? buildParentHubUrl(activeTeamSlug) : null
          }
          setupSlotAssignments={setupSlotAssignments}
          setupSlotLabelOverrides={setupSlotLabelOverrides}
          onSetupSlotAssignmentsChange={setSetupSlotAssignments}
          onSetupSlotLabelOverridesChange={setSetupSlotLabelOverrides}
          setupPitchKey={setupPitchKey}
          setupAssignmentsRef={setupAssignmentsRef}
          setupLabelOverridesRef={setupLabelOverridesRef}
          guestAgeGroup={resolveTeamAgeGroup(
            teams.find((team) => team.id === activeTeamId)?.age_group,
          )}
          onAddGuestFromPool={async (playerId) => {
            await addGuestFromPool(playerId)
            setToast('Guest player added to this match')
          }}
          loadAgeGroupPool={(ageGroup) =>
            fetchAgeGroupPoolPlayers(ageGroup, { clubId: currentClubId })
          }
        />
        <PlayerEditModal
          draft={editDraft}
          onChange={setEditDraft}
          onSave={() => void savePlayerDraft()}
          onClose={() => setEditDraft(null)}
        />
      </>
    )
  }

  if (appMode === 'team') {
    if (!activeTeamId) return null

    return (
      <>
        <TeamManagementScreen
          activeTeamId={activeTeamId}
          activeTeamName={activeTeamName}
          activeTeamFormat={activeTeamFormat}
          activeTeamAgeGroup={activeTeamAgeGroup}
          teamSwitcher={screenTeamSwitcher}
          rosterLoading={rosterLoading}
          teamRoster={teamRoster}
          suggestedJersey={suggestedJersey}
          lineupPresets={lineupPresets}
          onRefreshPresets={refreshLineupPresets}
          onRefreshRoster={loadFullTeamRoster}
          onAddPlayer={addPlayer}
          onUpdatePlayer={updatePlayer}
          onSetPlayerActive={setPlayerActive}
          onSavePreset={saveLineupPreset}
          onDeletePreset={removeLineupPreset}
          primaryCoachName={activeTeamPrimaryCoachName}
          coachOptions={allCoachNames}
          onUpdatePrimaryCoach={async (name) => {
            await updateTeamPrimaryCoach(name)
          }}
          scheduledMatches={scheduledMatches}
          scheduledLoading={scheduledLoading}
          onRefreshScheduledMatches={refreshScheduledMatches}
          onCreateScheduledMatch={createScheduledMatch}
          onDeleteScheduledMatch={removeScheduledMatch}
          onUseScheduledMatch={loadScheduledMatchIntoSetup}
          onBackToHome={() => setAppMode('home')}
          onToast={setToast}
          canUseSprocketIntegration={canUseSprocketIntegration}
        />
      </>
    )
  }

  if (appMode === 'recap_history') {
    if (!activeTeamId) return null

    return (
      <>
        <MatchRecapHistoryScreen
          activeTeamId={activeTeamId}
          activeTeamName={activeTeamName}
          teamSwitcher={screenTeamSwitcher}
          onOpenRecap={(id) => void handleOpenMatchRecap(id, 'recap_history')}
          onDeleteMatch={handleDeleteMatch}
          canDeleteMatches={canDeleteMatches}
          onBackToHome={() => setAppMode('home')}
          onToast={setToast}
        />
      </>
    )
  }

  if (appMode === 'reporting') {
    if (!activeTeamId) return null

    return (
      <ReportingScreen
        activeTeamId={activeTeamId}
        activeTeamName={activeTeamName}
        teamSwitcher={screenTeamSwitcher}
        teamRoster={teamRoster}
        pendingReviewMatches={pendingReviewMatches}
        initialTab={reportingTab}
        onOpenPendingReview={(id) => void handleOpenPendingReview(id)}
        onOpenMatchRecap={(id) => void handleOpenMatchRecap(id, 'reporting')}
        onViewRecaps={() => setAppMode('recap_history')}
        onOpenImpact={openImpactReport}
        showCorners={cornersVisible}
        onRefreshRoster={loadFullTeamRoster}
        onBackToHome={() => setAppMode('home')}
      />
    )
  }

  if (appMode === 'impact') {
    return (
      <ImpactReport
        activeTeamId={activeTeamId}
        activeSeasonId={activeSeason?.id ?? null}
        showCorners={cornersVisible}
        teamSwitcher={screenTeamSwitcher}
        onBackToHome={() => {
          leaveImpactPath()
          setAppMode('home')
        }}
      />
    )
  }

  if (appMode === 'halftime') {
    if (activeTeamSport === 'basketball') {
      return (
        <BasketballQuarterBreak
          title={overtimePending ? 'Overtime lineup' : `Break · After Quarter ${currentPeriod}`}
          teamName={matchTeamName}
          opponent={matchOpponent}
          homeScore={homeScore}
          awayScore={awayScore}
          players={players}
          starters={halftimeSecondHalf}
          onToggleStarter={setHalftimeStarter}
          startLabel={overtimePending ? 'Start Overtime' : `Start Quarter ${Math.min(totalPeriods, currentPeriod + 1)}`}
          canStart={canBeginSecondHalf}
          onStart={() => {
            if (overtimePending) void handleBeginOvertime()
            else void handleBeginSecondHalf()
          }}
          onHome={() => setAppMode('basketball')}
        />
      )
    }
    return (
      <>
        <HalftimePage
          teamName={matchTeamName}
          opponent={matchOpponent}
          seconds={matchClockRef.current.get()}
          halfLengthMinutes={halfLengthMinutes}
          endedPeriod={currentPeriod}
          nextPeriod={Math.min(totalPeriods, currentPeriod + 1)}
          totalPeriods={totalPeriods}
          players={players}
          secondHalfFormation={resolveFormationIdForFormat(
            matchFormations.second,
            activeTeamFormat,
          )}
          onSetSecondHalfFormation={setSecondHalfFormation}
          secondHalfStarters={halftimeSecondHalf}
          initialSlotAssignments={halftimeSlotAssignments}
          initialSlotLabelOverrides={halftimeSlotLabelOverrides}
          assignmentsResetKey={`halftime-${matchId ?? 'local'}-${halftimePitchKey}`}
          halftimeAssignmentsRef={halftimeAssignmentsRef}
          halftimeLabelOverridesRef={halftimeLabelOverridesRef}
          onSlotAssignmentsChange={setHalftimeSlotAssignments}
          onSlotLabelOverridesChange={setHalftimeSlotLabelOverrides}
          lineupPresets={lineupPresets}
          onLoadLineupPreset={handleLoadHalftimePreset}
          onAssignSecondHalfStarter={(playerId, _role, tacticalPosition) => {
            setHalftimeStarter(playerId, true)
            setPlayers((prev) =>
              prev.map((p) =>
                p.id === playerId ? { ...p, matchPosition: tacticalPosition } : p,
              ),
            )
          }}
          onRemoveSecondHalfStarter={(playerId) => setHalftimeStarter(playerId, false)}
          onBringIn={(playerId) => changePlayerAvailability(playerId, { attending: true })}
          onMarkOut={(playerId, reason) =>
            changePlayerAvailability(playerId, { attending: false, reason })
          }
          onBeginSecondHalf={() => void handleBeginSecondHalf()}
          canBeginSecondHalf={canBeginSecondHalf}
          onBackToHome={() => setAppMode('home')}
          activeTeamFormat={activeTeamFormat}
          teamId={activeTeamId}
          matchId={matchId}
          otherStaff={otherStaff}
        />
      </>
    )
  }

  if (appMode === 'penalty_shootout') {
    return (
      <PenaltyShootoutScreen
        teamName={matchTeamName}
        opponent={matchOpponent}
        regulationHomeScore={homeScore}
        regulationAwayScore={awayScore}
        players={players}
        gkPlayerId={pkGkPlayerId}
        onGkPlayerChange={handlePkGkPlayerChange}
        initialRounds={pkInitialRounds}
        onRecordAttempt={handleRecordPkAttempt}
        onUpdateAttempt={handleUpdatePkAttempt}
        onFinalize={async ({ homePkScore: homePk, awayPkScore: awayPk, pkWinnerIsUs: weWon }) => {
          try {
            await finalizePenaltyShootout({
              homePkScore: homePk,
              awayPkScore: awayPk,
              pkWinnerIsUs: weWon,
            })
            setToast(
              weWon
                ? `Won on PKs ${homePk}–${awayPk}`
                : `Lost on PKs ${homePk}–${awayPk}`,
            )
          } catch (err) {
            setToast(err instanceof Error ? err.message : 'Failed to finalize shootout')
          }
        }}
        onBackToHome={() => setAppMode('home')}
        otherStaff={otherStaff}
      />
    )
  }

  if (appMode === 'recap' && matchId && activeTeamSport === 'basketball') {
    return (
      <BasketballGameRecap
        matchId={matchId}
        teamName={matchTeamName}
        opponent={matchOpponent}
        homeScore={homeScore}
        awayScore={awayScore}
        halfLengthMinutes={halfLengthMinutes}
        players={players}
        alreadyFinal={matchStatus === 'final'}
        onHome={handleExitRecap}
        onToast={setToast}
      />
    )
  }

  if (appMode === 'recap' && matchId) {
    return (
      <>
        <PostGameRecap
          matchId={matchId}
          teamName={matchTeamName}
          coachName={matchCoachName}
          opponent={matchOpponent}
          locationType={matchLocationType}
          homeScore={homeScore}
          awayScore={awayScore}
          homePkScore={homePkScore}
          awayPkScore={awayPkScore}
          pkWinnerIsUs={pkWinnerIsUs}
          halfLengthMinutes={halfLengthMinutes}
          showCorners={cornersVisible}
          seasons={seasons}
          players={players}
          teamSlug={activeTeamSlug}
          isCompletedMatch={matchStatus === 'final'}
          openInEditMode={
            matchStatus === 'final' &&
            (recapReturnMode === 'recap_history' || recapReturnMode === 'reporting')
          }
          onFinalize={() => void handleFinalizeRecap()}
          onDeleteMatch={handleDeleteMatch}
          canDeleteMatches={canDeleteMatches}
          onGoalRemoved={applyRemovedGoal}
          onHome={handleExitRecap}
          onToast={setToast}
        />
      </>
    )
  }

  if (activeTeamSport === 'basketball') {
    return (
      <ErrorBoundary sectionLabel="Live Match" resetKey={matchId} className="min-h-0 flex-1">
        <BasketballLiveScreen
          teamName={matchTeamName}
          opponent={matchOpponent}
          homeScore={homeScore}
          awayScore={awayScore}
          currentPeriod={currentPeriod}
          totalPeriods={totalPeriods}
          periodClockStarted={periodClockStarted}
          running={running}
          matchId={matchId}
          players={players}
          onLogPlay={handleBasketballPlay}
          onSwap={handleLiveSwap}
          onSubIn={handleLiveSubIn}
          onStartPeriod={handleStartFirstHalf}
          onEndPeriod={requestEndPeriod}
          onEndGame={requestEndGame}
          onHome={() => setAppMode('basketball')}
          onDelete={canDeleteMatches ? () => setLiveDeleteConfirmOpen(true) : undefined}
        />
        {liveDeleteConfirmOpen && canDeleteMatches ? (
          <ModalSuspense>
            <DeleteMatchConfirmModal
              open
              matchLabel={
                matchId
                  ? `${matchTeamName || 'Team'} vs ${matchOpponent.trim() || 'Opponent'}`
                  : undefined
              }
              busy={liveDeleting}
              onCancel={() => {
                if (!liveDeleting) setLiveDeleteConfirmOpen(false)
              }}
              onConfirm={() => void handleConfirmLiveDeleteMatch()}
            />
          </ModalSuspense>
        ) : null}
        {basketballTieOpen ? (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center">
            <div className="w-full max-w-md space-y-3 rounded-2xl border-2 border-border bg-card p-4">
              <h2 className="font-display text-xl font-black uppercase">Tied game</h2>
              <p className="text-sm text-muted-foreground">
                {homeScore}–{awayScore}. Start one overtime quarter, or end it as a tie.
              </p>
              <button
                type="button"
                onClick={() => {
                  setBasketballTieOpen(false)
                  setOvertimePending(true)
                  void handleEnterHalftime()
                }}
                className="min-h-12 w-full rounded-xl bg-neon font-black uppercase tracking-wide text-neon-foreground"
              >
                Start overtime
              </button>
              <button
                type="button"
                disabled={endingMatch}
                onClick={() => {
                  setBasketballTieOpen(false)
                  const clockSeconds = endWhistleSecondsRef.current ?? matchClockRef.current.get()
                  setEndingMatch(true)
                  void finishGame(clockSeconds, { endedOnTime: !isInAddedTime(clockSeconds) })
                    .then(() => setToast('Match complete'))
                    .catch((err) =>
                      setToast(err instanceof Error ? err.message : 'Failed to end match'),
                    )
                    .finally(() => setEndingMatch(false))
                }}
                className="min-h-12 w-full rounded-xl border-2 border-border font-black uppercase tracking-wide"
              >
                End as a tie
              </button>
            </div>
          </div>
        ) : null}
      </ErrorBoundary>
    )
  }

  return (
    <ErrorBoundary sectionLabel="Live Match" resetKey={matchId} className="min-h-0 flex-1">
    <main className={APP_SHELL_LOCKED}>
      <MatchHeader
        pinned
        teamName={matchTeamName}
        coachName={matchCoachName}
        opponent={matchOpponent}
        homeScore={homeScore}
        awayScore={awayScore}
        homeShots={homeShots}
        awayShots={awayShots}
        homeSaves={homeSaves}
        awaySaves={awaySaves}
        homeCorners={homeCorners}
        awayCorners={awayCorners}
        showCorners={cornersVisible}
        period={period}
        currentPeriod={currentPeriod}
        totalPeriods={totalPeriods}
        halfLengthMinutes={halfLengthMinutes}
        running={running}
        periodClockStarted={periodClockStarted}
        periodLabel={extraTimeHalf ? extraTimePeriodLabel(extraTimeHalf) : undefined}
        periodBadgeLabel={extraTimeHalf ? extraTimePeriodShort(extraTimeHalf) : undefined}
        isTest={matchIsTest}
        syncPending={syncPending}
        wakeLockActive={wakeLockActive}
        onAdjustMatchSettings={() => setAdjustSettingsOpen(true)}
        onHome={() => setAppMode('home')}
        onLogGoal={() => openGoalWizard('us')}
        onOpponentGoal={openOpponentGoal}
        onModifyGoals={(side) => setModifyGoalsSide(side)}
        onLogShot={(side) => openShotSaveTag('shot', side)}
        onLogSave={(side) => openShotSaveTag('save', side)}
        onLogCorner={commitTeamCorner}
        onLogCard={() => setCardWizardOpen(true)}
        onShareStatTracker={
          ENABLE_STAT_TRACKER && matchId
            ? () => void handleShareStatTracker()
            : undefined
        }
        otherStaff={otherStaff}
      />

      <div className={`${APP_CONTAINER} min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-y-contain pt-4 pb-40 md:space-y-6 md:pt-5 md:pb-44`}>
        {ENABLE_QA_SPEED ? (
          <QaSpeedControls speed={qaSpeedMultiplier} onSpeedChange={setQaSpeedMultiplier} />
        ) : null}

        {ENABLE_STAT_TRACKER && matchId ? (
          <SidelineStatsPanel matchId={matchId} players={players} />
        ) : null}

        {ENABLE_SUB_ASSISTANT ? (
          <SubCountdownTimer
            intervalSeconds={subIntervalSeconds}
            running={running}
            periodClockStarted={periodClockStarted}
          />
        ) : null}

        <TacticBoardEntry
          teamId={activeTeamId}
          matchId={matchId}
          phase="live"
          format={activeTeamFormat}
        />

        <LiveTacticalPitch
          ref={livePitchRef}
          key={period}
          periodKey={period}
          formationId={activeFormation}
          onFormationSwitch={handleLiveFormationSwitch}
          players={players}
          halfLengthMinutes={halfLengthMinutes}
          maxFieldPlayers={maxFieldPlayers}
          teamFormat={activeTeamFormat}
          teamId={activeTeamId}
          initialSlotAssignments={
            currentPeriod > 1 ? secondHalfSlotAssignments : firstHalfSlotAssignments
          }
          onSwap={handleLiveSwap}
          onSubIn={handleLiveSubIn}
          onSubOut={handleLiveSubOut}
          onReassignPosition={handleLiveReassignPosition}
          onBringIn={(playerId) => changePlayerAvailability(playerId, { attending: true })}
          onMarkOut={(playerId, reason) =>
            changePlayerAvailability(playerId, { attending: false, reason })
          }
          onSlotAssignmentsChange={persistReadyToStartLineup}
          lineupDraftIsSourceOfTruth={!periodClockStarted}
        />
      </div>

      <StickyMatchActionBar>
        {!periodClockStarted && extraTimeHalf ? (
          <PeriodStartButton
            label={startExtraTimeButtonLabel(extraTimeHalf)}
            onStart={handleStartExtraTime}
          />
        ) : !periodClockStarted && currentPeriod === 1 ? (
          <PeriodStartButton
            label={startPeriodButtonLabel(1, totalPeriods)}
            onStart={handleStartFirstHalf}
          />
        ) : periodClockStarted && extraTimeHalf ? (
          <button
            type="button"
            onClick={requestEndExtraTime}
            className="w-full min-h-14 touch-manipulation rounded-2xl bg-orange-600 py-5 font-display text-2xl font-black uppercase tracking-wider text-white shadow-xl shadow-orange-600/40 transition-transform active:scale-[0.98] active:brightness-95"
          >
            {endExtraTimeButtonLabel(extraTimeHalf)}
          </button>
        ) : periodClockStarted ? (
          <EndPeriodButton
            currentPeriod={currentPeriod}
            totalPeriods={totalPeriods}
            onEndPeriod={requestEndPeriod}
            onEndGame={requestEndGame}
          />
        ) : null}
        {canDeleteMatches ? (
          <button
            type="button"
            onClick={() => setLiveDeleteConfirmOpen(true)}
            className="delete-match-action min-h-11 w-full touch-manipulation rounded-xl border-2 border-danger/70 bg-danger/10 py-2.5 text-xs font-bold uppercase tracking-widest text-danger active:scale-[0.98]"
          >
            Delete Game / Clear Match Data
          </button>
        ) : null}
      </StickyMatchActionBar>

      {shotSaveTag ? (
        <ModalSuspense>
          <ShotSaveTagSheet
            open
            kind={shotSaveTag.kind}
            side={shotSaveTag.side}
            step={shotSaveTag.step}
            shotType={shotSaveTag.shotType}
            players={players}
            onSelectType={handleSelectShotType}
            onSelectPlayer={handleSelectShotSavePlayer}
            onDontTag={handleDontTagShotSave}
            onClose={closeShotSaveTag}
          />
        </ModalSuspense>
      ) : null}

      {goalWizardOpen ? (
        <GoalWizardModal
          open={goalWizardOpen}
          team={goalWizardTeam}
          step={goalWizardStep}
          includesCornerStep={goalWizardStep === 'corner' || goalFromCorner !== null}
          shotType={goalShotType}
          players={players}
          scorerId={goalScorerId}
          onSelectCorner={handleSelectCorner}
          onSelectType={handleSelectGoalType}
          onSelectScorer={handleSelectGoalScorer}
          onSelectAssist={handleCompleteGoal}
          onDontTag={handleDontTagGoal}
          onClose={closeGoalWizardFromSheet}
        />
      ) : null}

      {opponentGoalSheetOpen ? (
        <OpponentGoalCategorySheet
          open={opponentGoalSheetOpen}
          onSelect={handleOpponentGoalCategory}
          onSkip={() => handleOpponentGoalCategory(null)}
          onClose={() => handleOpponentGoalCategory(null)}
        />
      ) : null}

      {cardWizardOpen ? (
        <ModalSuspense>
          <CardWizardModal
            open={cardWizardOpen}
            players={players}
            onConfirm={handleConfirmCard}
            onClose={() => setCardWizardOpen(false)}
          />
        </ModalSuspense>
      ) : null}

      {liveDeleteConfirmOpen && canDeleteMatches ? (
        <ModalSuspense>
          <DeleteMatchConfirmModal
            open={liveDeleteConfirmOpen && canDeleteMatches}
            matchLabel={
              matchId
                ? `${matchTeamName || 'Team'} vs ${matchOpponent.trim() || 'Opponent'}`
                : undefined
            }
            busy={liveDeleting}
            onCancel={() => {
              if (!liveDeleting) setLiveDeleteConfirmOpen(false)
            }}
            onConfirm={() => void handleConfirmLiveDeleteMatch()}
          />
        </ModalSuspense>
      ) : null}

      {tiedGameOpen ? (
        <ModalSuspense>
          <TiedGameModal
            open={tiedGameOpen}
            homeScore={homeScore}
            awayScore={awayScore}
            busy={endingMatch}
            onSelectExtraTime={(minutes) => void handleTiedGameExtraTime(minutes)}
            onSelectPenaltyShootout={() => void handleTiedGamePenaltyShootout()}
            onCancel={() => {
              if (!endingMatch) setTiedGameOpen(false)
            }}
          />
        </ModalSuspense>
      ) : null}

      {adjustSettingsOpen ? (
        <ModalSuspense>
          <LiveClockValue>
            {(remainingSeconds) => (
              <AdjustMatchSettingsSheet
                open={adjustSettingsOpen}
                halfLengthMinutes={halfLengthMinutes}
                remainingSeconds={remainingSeconds}
                periodClockStarted={periodClockStarted}
                currentPeriod={currentPeriod}
                totalPeriods={totalPeriods}
                stepMinutes={cornersVisible ? undefined : INDOOR_HALF_LENGTH_STEP_MINUTES}
                busy={adjustSettingsBusy}
                onSave={(next) => void handleSaveHalfLength(next)}
                onClose={() => {
                  if (!adjustSettingsBusy) setAdjustSettingsOpen(false)
                }}
              />
            )}
          </LiveClockValue>
        </ModalSuspense>
      ) : null}

      {modifyGoalsSide && matchId ? (
        <ModalSuspense>
          <ModifyGoalsSheet
            open
            side={modifyGoalsSide}
            matchId={matchId}
            players={players}
            teamName={matchTeamName}
            opponent={matchOpponent}
            teamSlug={activeTeamSlug}
            onRemoved={(result) => {
              applyRemovedGoal(result)
              setModifyGoalsSide(null)
            }}
            onUpdated={() => setModifyGoalsSide(null)}
            onToast={setToast}
            onClose={() => setModifyGoalsSide(null)}
          />
        </ModalSuspense>
      ) : null}

      {earlyStopIntent ? (
        <ModalSuspense>
          <LiveClockValue>
            {(remainingSeconds) => (
              <EarlyPeriodStopModal
                open
                {...earlyPeriodStopPrompt({
                  remainingSeconds,
                  periodLabel:
                    earlyStopIntent === 'extra_time'
                      ? extraTimePeriodLabel(extraTimeHalf ?? 1)
                      : formatPeriodLong(currentPeriod, totalPeriods),
                  endsMatch:
                    earlyStopIntent === 'game' ||
                    (earlyStopIntent === 'extra_time' && extraTimeHalf === 2),
                })}
                onCancel={() => setEarlyStopIntent(null)}
                onConfirm={confirmEarlyPeriodStop}
              />
            )}
          </LiveClockValue>
        </ModalSuspense>
      ) : null}
    </main>
    </ErrorBoundary>
  )
  }

  return (
    <MatchClockProvider store={matchClockStore}>
    <CoachAppLayout
      navOpen={navOpen}
      onOpenChange={setNavOpen}
      items={navItems}
      onNavigate={handleNavNavigate}
      teams={teamOptions}
      activeTeamId={activeTeamId}
      onTeamChange={setActiveTeamId}
      teamSwitchDisabled={teamSwitchDisabled}
      teamLabel={activeTeamName || undefined}
      staffRoleLabel={
        currentClubId &&
        !clubMemberships.some((row) => row.clubId === currentClubId) &&
        (isPlatformAdmin || isSystemAdmin)
          ? isPlatformAdmin
            ? 'Platform Admin'
            : 'System Admin'
          : role
            ? formatAppRoleLabel(role)
            : null
      }
      userEmail={user?.email ?? null}
      onSignOut={() => void signOut()}
      clubs={accessibleClubs.map((club) => ({ id: club.id, name: club.name }))}
      activeClubId={currentClubId}
      onClubChange={setCurrentClubId}
      toast={toastOverlay}
    >
      {renderScreen()}
      {menuTacticOpen ? (
        <ModalSuspense>
          <TacticBoardSheet
            teamId={activeTeamId}
            matchId={
              appMode === 'match' || appMode === 'halftime' || appMode === 'penalty_shootout'
                ? matchId
                : null
            }
            phase={menuTacticPhase(appMode)}
            format={activeTeamFormat}
            onClose={() => setMenuTacticOpen(false)}
          />
        </ModalSuspense>
      ) : null}
    </CoachAppLayout>
    </MatchClockProvider>
  )
}
