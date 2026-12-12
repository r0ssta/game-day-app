/**
 * Single source of truth for match orchestration Zod schemas.
 * Kept under api/_lib so Vercel Node handlers do not depend on Vite path aliases.
 * The Vite app re-exports this module from src/schemas/match-actions.ts.
 */
import { z } from 'zod'

export const MatchActionSideSchema = z.enum(['home', 'away'])
export const MatchTeamEventKindSchema = z.enum(['shot', 'save', 'corner'])

/** Coach-facing labels stored on match_events.event_notes for shots and saves. */
export const SHOT_TYPES = ['Free Kick', 'PK', 'Short-range', 'Long-range'] as const

export const ShotTypeSchema = z.enum(SHOT_TYPES)
export type ShotType = z.infer<typeof ShotTypeSchema>

export const OWN_GOAL_TYPE = 'Own Goal' as const

/** Goal wizard labels. Own Goal is a goal tag only — not a shot/save type. */
export const GOAL_TYPES = [...SHOT_TYPES, OWN_GOAL_TYPE] as const

export const GoalTypeSchema = z.enum(GOAL_TYPES)
export type GoalType = z.infer<typeof GoalTypeSchema>

export function parseShotType(notes: string | null | undefined): ShotType | null {
  const parsed = ShotTypeSchema.safeParse((notes ?? '').trim())
  return parsed.success ? parsed.data : null
}

export function parseGoalType(notes: string | null | undefined): GoalType | null {
  const parsed = GoalTypeSchema.safeParse((notes ?? '').trim())
  return parsed.success ? parsed.data : null
}

export function isOwnGoalType(notes: string | null | undefined): boolean {
  return parseGoalType(notes) === OWN_GOAL_TYPE
}

/** Shot / save / corner from the live match dashboard. */
export const LogTeamEventInputSchema = z.object({
  matchId: z.string().uuid(),
  side: MatchActionSideSchema,
  eventKind: MatchTeamEventKindSchema,
  timestamp: z.number().int().finite(),
  formation: z.string().catch(''),
  /** Home shot taker, home save keeper, or our shooter on an opponent save. */
  playerId: z.string().uuid().nullable().optional(),
  /** When true, also insert the paired auto-shot (save → opposing shot). Default true. */
  pairAutoShot: z.boolean().optional().default(true),
  /** Optional shot type. Omit or null when the coach skips the tag. */
  eventNotes: ShotTypeSchema.nullable().optional(),
})

export type LogTeamEventInput = z.infer<typeof LogTeamEventInputSchema>

/** Coach-facing labels stored on match_events.event_notes for opponent_goal. */
export const OPPONENT_GOAL_CATEGORIES = [
  'Unforced Error',
  'Caught on the Counter',
  'Set Piece / PK',
  'Great Play',
  'Own Goal',
] as const

export const OpponentGoalCategorySchema = z.enum(OPPONENT_GOAL_CATEGORIES)
export type OpponentGoalCategory = z.infer<typeof OpponentGoalCategorySchema>

export function parseOpponentGoalCategory(
  notes: string | null | undefined,
): OpponentGoalCategory | null {
  const parsed = OpponentGoalCategorySchema.safeParse((notes ?? '').trim())
  return parsed.success ? parsed.data : null
}

/** Our goal or opponent goal from the live match dashboard. */
export const LogGoalInputSchema = z
  .object({
    matchId: z.string().uuid(),
    ourGoal: z.boolean(),
    isPk: z.boolean().default(false),
    scorerId: z.string().uuid().nullable().optional(),
    assistPlayerId: z.string().uuid().nullable().optional(),
    scorerLabel: z.string().optional(),
    assistLabel: z.string().nullable().optional(),
    timestamp: z.number().int().finite(),
    formation: z.string().catch(''),
    /** Current scores before this goal (client snapshot for push copy). */
    homeScoreBefore: z.number().int().nonnegative(),
    awayScoreBefore: z.number().int().nonnegative(),
    teamName: z.string().catch('Home'),
    opponent: z.string().catch('Opponent'),
    teamSlug: z.string().nullable().optional(),
    /** On-field attending player IDs for plus/minus bump. */
    onFieldPlayerIds: z.array(z.string().uuid()).default([]),
    pairAutoShot: z.boolean().optional().default(true),
    /**
     * Our goal: optional shot type. Opponent goal: optional category.
     * Omit or null when the coach skips the tag.
     */
    eventNotes: z.string().nullable().optional(),
    /**
     * Coach answer when a same-side corner was recent.
     * Null when the question was not asked.
     */
    fromCorner: z.boolean().nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.ourGoal &&
      value.assistPlayerId &&
      value.scorerId &&
      value.assistPlayerId === value.scorerId
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'assistPlayerId cannot equal scorerId',
        path: ['assistPlayerId'],
      })
    }
    if (value.eventNotes == null || value.eventNotes.trim() === '') return
    const notesOk = value.ourGoal
      ? parseGoalType(value.eventNotes) != null
      : parseOpponentGoalCategory(value.eventNotes) != null
    if (!notesOk) {
      ctx.addIssue({
        code: 'custom',
        message: value.ourGoal
          ? 'eventNotes must be a goal type for our goals'
          : 'eventNotes must be an opponent-goal category',
        path: ['eventNotes'],
      })
    }
  })

export type LogGoalInput = z.infer<typeof LogGoalInputSchema>

/**
 * End regulation / move match to pending_review (or prepare PK shootout).
 * Client still updates local clock/players; server persists DB side-effects.
 */
export const EndRegulationInputSchema = z
  .object({
    matchId: z.string().uuid(),
    clockSeconds: z.number().int().finite(),
    halfLengthMinutes: z.number().positive(),
    formation: z.string().catch(''),
    endedOnTime: z.boolean().nullable().optional(),
    enterPenaltyShootout: z.boolean().optional().default(false),
    /** Tournament knockout: start extra-time first half instead of full time. */
    enterExtraTime: z.boolean().optional().default(false),
    /** Extra-time first half ended — start extra-time second half. */
    advanceExtraTime: z.boolean().optional().default(false),
    extraTimeHalfMinutes: z.number().int().min(1).max(30).optional(),
    /** Players still on the field at whistle — each gets a period_end sub_out. */
    onFieldPlayerIds: z.array(z.string().uuid()).default([]),
    /**
     * Banked totals after closing open stints at the whistle. Required for accurate
     * full-time minutes — clearing subbed_in_at without these wiped the final stint.
     */
    onFieldPlayers: z
      .array(
        z.object({
          playerId: z.string().uuid(),
          totalSecondsPlayed: z.number().nonnegative(),
        }),
      )
      .default([]),
    homeScore: z.number().int().nonnegative().optional(),
    awayScore: z.number().int().nonnegative().optional(),
    teamName: z.string().optional(),
    opponent: z.string().optional(),
    teamSlug: z.string().nullable().optional(),
    sendFullTimePush: z.boolean().optional().default(true),
  })
  .superRefine((value, ctx) => {
    const continuations = [
      value.enterPenaltyShootout,
      value.enterExtraTime,
      value.advanceExtraTime,
    ].filter(Boolean)
    if (continuations.length > 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Choose only one of extra time, advance extra time, or penalty shootout',
        path: ['enterPenaltyShootout'],
      })
    }
    if (value.enterExtraTime && value.extraTimeHalfMinutes == null) {
      ctx.addIssue({
        code: 'custom',
        message: 'extraTimeHalfMinutes is required when entering extra time',
        path: ['extraTimeHalfMinutes'],
      })
    }
  })

export type EndRegulationInput = z.infer<typeof EndRegulationInputSchema>

/** Post-game finalize: persist plus/minus from events and set status to final. */
export const FinalizeReviewInputSchema = z.object({
  matchId: z.string().uuid(),
})

export type FinalizeReviewInput = z.infer<typeof FinalizeReviewInputSchema>

/** Yellow / red card from the live match dashboard. */
export const LogCardInputSchema = z.object({
  matchId: z.string().uuid(),
  playerId: z.string().uuid(),
  kind: z.enum(['yellow', 'red']),
  timestamp: z.number().int().finite(),
  formation: z.string().catch(''),
  /** Yellow count before this card (client snapshot) — used to detect 2nd yellow. */
  yellowCardCountBefore: z.number().int().nonnegative(),
  /** Whether the player was on the field when the card was issued. */
  isOnField: z.boolean(),
  /** Played seconds after local send-off clock finalize (optional). */
  totalSecondsPlayed: z.number().nonnegative().optional(),
  playerLabel: z.string().min(1),
  teamSlug: z.string().nullable().optional(),
})

export type LogCardInput = z.infer<typeof LogCardInputSchema>

/**
 * Live substitution: bench in, field out, or swap (out then in).
 * Client applies local player state first; server persists events + match_stats + push.
 */
export const LogSubstitutionInputSchema = z
  .object({
    matchId: z.string().uuid(),
    kind: z.enum(['in', 'out', 'swap']),
    timestamp: z.number().int().finite(),
    formation: z.string().catch(''),
    /** Bench player coming on — required for `in` and `swap`. */
    benchPlayerId: z.string().uuid().optional(),
    /** Field player coming off — required for `out` and `swap`. */
    fieldPlayerId: z.string().uuid().optional(),
    /** Tactical slot label stored on sub_in event_notes / match_position. */
    tacticalPosition: z.string().optional(),
    /** Remaining countdown when the bench player entered (subbed_in_at). */
    benchSubbedInAt: z.number().finite().nullable().optional(),
    /** Accumulated play seconds after finalizing the outgoing stint. */
    fieldTotalSecondsPlayed: z.number().nonnegative().optional(),
    benchPlayerLabel: z.string().optional(),
    fieldPlayerLabel: z.string().optional(),
    currentPeriod: z.number().int().positive(),
    totalPeriods: z.union([z.literal(2), z.literal(3), z.literal(4)]),
    teamSlug: z.string().nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'in' || value.kind === 'swap') {
      if (!value.benchPlayerId) {
        ctx.addIssue({
          code: 'custom',
          message: 'benchPlayerId is required for in/swap',
          path: ['benchPlayerId'],
        })
      }
      if (value.benchSubbedInAt === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'benchSubbedInAt is required for in/swap',
          path: ['benchSubbedInAt'],
        })
      }
      if (!value.benchPlayerLabel?.trim()) {
        ctx.addIssue({
          code: 'custom',
          message: 'benchPlayerLabel is required for in/swap',
          path: ['benchPlayerLabel'],
        })
      }
    }
    if (value.kind === 'out' || value.kind === 'swap') {
      if (!value.fieldPlayerId) {
        ctx.addIssue({
          code: 'custom',
          message: 'fieldPlayerId is required for out/swap',
          path: ['fieldPlayerId'],
        })
      }
      if (typeof value.fieldTotalSecondsPlayed !== 'number') {
        ctx.addIssue({
          code: 'custom',
          message: 'fieldTotalSecondsPlayed is required for out/swap',
          path: ['fieldTotalSecondsPlayed'],
        })
      }
      if (!value.fieldPlayerLabel?.trim()) {
        ctx.addIssue({
          code: 'custom',
          message: 'fieldPlayerLabel is required for out/swap',
          path: ['fieldPlayerLabel'],
        })
      }
    }
    if (
      value.kind === 'swap' &&
      value.benchPlayerId &&
      value.fieldPlayerId &&
      value.benchPlayerId === value.fieldPlayerId
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'benchPlayerId cannot equal fieldPlayerId',
        path: ['benchPlayerId'],
      })
    }
  })

export type LogSubstitutionInput = z.infer<typeof LogSubstitutionInputSchema>

/**
 * Start or end a regulation period (not full-time — use EndRegulation for that).
 * `start` covers kickoff (period 1 → match_start push) and post-intermission starts.
 * `end` covers intermediate whistle → intermission (period_end push + period_end sub_outs).
 */
export const LogPeriodInputSchema = z
  .object({
    matchId: z.string().uuid(),
    kind: z.enum(['start', 'end']),
    /** Period being started, or period that just ended. */
    period: z.number().int().positive(),
    totalPeriods: z.union([z.literal(2), z.literal(3), z.literal(4)]),
    clockSeconds: z.number().int().finite(),
    /** Client whistle / resume timestamp so the server does not drift the clock. */
    periodStartTime: z.string().datetime({ offset: true }).optional(),
    halfLengthMinutes: z.number().positive(),
    formation: z.string().catch(''),
    teamName: z.string().min(1),
    opponent: z.string().catch('Opponent'),
    teamSlug: z.string().nullable().optional(),
    homeScore: z.number().int().nonnegative().optional(),
    awayScore: z.number().int().nonnegative().optional(),
    /** Optional DB period code (`1st` / `2nd`) when starting the next period. */
    periodCode: z.enum(['1st', '2nd', '3rd', '4th', 'OT']).optional(),
    /** Insert starting-lineup sub_in rows (next-period starts). */
    insertStarterEvents: z.boolean().optional().default(false),
    starters: z
      .array(
        z.object({
          playerId: z.string().uuid(),
          label: z.string().min(1),
          matchPosition: z.string().nullable().optional(),
          subbedInAt: z.number().finite().nullable().optional(),
          totalSecondsPlayed: z.number().nonnegative().optional(),
        }),
      )
      .default([]),
    onFieldPlayers: z
      .array(
        z.object({
          playerId: z.string().uuid(),
          totalSecondsPlayed: z.number().nonnegative(),
        }),
      )
      .default([]),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'end') {
      if (typeof value.homeScore !== 'number' || typeof value.awayScore !== 'number') {
        ctx.addIssue({
          code: 'custom',
          message: 'homeScore and awayScore are required when ending a period',
          path: ['homeScore'],
        })
      }
    }
  })

export type LogPeriodInput = z.infer<typeof LogPeriodInputSchema>

/**
 * One penalty-shootout attempt from the live PK screen.
 * Client updates local rounds/scores first; server persists the event + match PK scores.
 */
export const LogPkAttemptInputSchema = z
  .object({
    matchId: z.string().uuid(),
    /** Shootout round (also stored as match_events.timestamp). */
    round: z.number().int().positive(),
    team: z.enum(['us', 'opponent']),
    result: z.enum(['make', 'miss']),
    /** Required when team is `us` (our taker); omitted for opponent attempts. */
    playerId: z.string().uuid().nullable().optional(),
    formation: z.string().catch(''),
    /** PK scores before this attempt (client snapshot). */
    homePkScoreBefore: z.number().int().nonnegative(),
    awayPkScoreBefore: z.number().int().nonnegative(),
  })
  .superRefine((value, ctx) => {
    if (value.team === 'us' && !value.playerId) {
      ctx.addIssue({
        code: 'custom',
        message: 'playerId is required for our PK attempts',
        path: ['playerId'],
      })
    }
  })

export type LogPkAttemptInput = z.infer<typeof LogPkAttemptInputSchema>

/** Swap or clear an already-logged PK attempt (update/delete the existing row). */
export const UpdatePkAttemptInputSchema = z.object({
  matchId: z.string().uuid(),
  action: z.enum(['swap', 'clear']),
  eventId: z.string().uuid().optional(),
  round: z.number().int().positive(),
  team: z.enum(['us', 'opponent']),
  homePkScoreBefore: z.number().int().nonnegative(),
  awayPkScoreBefore: z.number().int().nonnegative(),
})

export type UpdatePkAttemptInput = z.infer<typeof UpdatePkAttemptInputSchema>

/**
 * Finalize a penalty shootout: persist PK scores + winner, move to pending_review,
 * and send the full-time parent push (skipped for testing matches).
 */
export const FinalizePkInputSchema = z
  .object({
    matchId: z.string().uuid(),
    homePkScore: z.number().int().nonnegative(),
    awayPkScore: z.number().int().nonnegative(),
    pkWinnerIsUs: z.boolean(),
    /** Regulation scores for full-time push copy. */
    homeScore: z.number().int().nonnegative(),
    awayScore: z.number().int().nonnegative(),
    teamName: z.string().min(1),
    opponent: z.string().catch('Opponent'),
    teamSlug: z.string().nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.homePkScore === value.awayPkScore) {
      ctx.addIssue({
        code: 'custom',
        message: 'PK scores cannot be tied when finalizing',
        path: ['homePkScore'],
      })
    }
    if (value.pkWinnerIsUs !== value.homePkScore > value.awayPkScore) {
      ctx.addIssue({
        code: 'custom',
        message: 'pkWinnerIsUs must match the PK score line',
        path: ['pkWinnerIsUs'],
      })
    }
  })

export type FinalizePkInput = z.infer<typeof FinalizePkInputSchema>

/**
 * Live formation switch or on-pitch position remap.
 * Client updates local pitch/players first; server persists events + match_stats.
 */
export const LogFormationInputSchema = z
  .object({
    matchId: z.string().uuid(),
    kind: z.enum(['switch', 'reassign']),
    timestamp: z.number().int().finite(),
    /** Formation id stored on the events (the formation in effect after the change). */
    formation: z.string().min(1),
    /** Human labels for formation_change notes — required for `switch`. */
    previousLabel: z.string().optional(),
    nextLabel: z.string().optional(),
    positionUpdates: z
      .array(
        z.object({
          playerId: z.string().uuid(),
          position: z.string().min(1),
          previousPosition: z.string().optional(),
        }),
      )
      .default([]),
    /** Players who no longer fit after a smaller formation — each gets a sub_out. */
    overflowPlayers: z
      .array(
        z.object({
          playerId: z.string().uuid(),
          totalSecondsPlayed: z.number().nonnegative(),
        }),
      )
      .default([]),
  })
  .superRefine((value, ctx) => {
    if (value.kind === 'switch') {
      if (!value.previousLabel?.trim() || !value.nextLabel?.trim()) {
        ctx.addIssue({
          code: 'custom',
          message: 'previousLabel and nextLabel are required when switching formation',
          path: ['previousLabel'],
        })
      }
    }
    if (value.kind === 'reassign' && value.positionUpdates.length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'positionUpdates is required when reassigning',
        path: ['positionUpdates'],
      })
    }
  })

export type LogFormationInput = z.infer<typeof LogFormationInputSchema>

/** Undo the most recent regulation goal for a side (live dashboard or recap). */
export const RemoveLastGoalInputSchema = z.object({
  matchId: z.string().uuid(),
  side: MatchActionSideSchema,
})

export type RemoveLastGoalInput = z.infer<typeof RemoveLastGoalInputSchema>

/** Why a specific goal is being removed from the score. */
export const RemoveGoalReasonSchema = z.enum(['accident', 'disallowed'])
export type RemoveGoalReason = z.infer<typeof RemoveGoalReasonSchema>

/** Remove a specific regulation goal (by event id) with a coach reason. */
export const RemoveGoalInputSchema = z.object({
  matchId: z.string().uuid(),
  eventId: z.string().uuid(),
  reason: RemoveGoalReasonSchema,
  /** Optional Parent Hub CDN purge tag. */
  teamSlug: z.string().nullable().optional(),
})

export type RemoveGoalInput = z.infer<typeof RemoveGoalInputSchema>

/**
 * Correct scorer / assist and/or minute on a regulation goal.
 * Credits apply only to our non-own-goal events; timestamp can be set on any goal.
 * Omit a field to leave it unchanged (`null` clears scorer/assist).
 */
export const UpdateGoalInputSchema = z
  .object({
    matchId: z.string().uuid(),
    eventId: z.string().uuid(),
    scorerId: z.string().uuid().nullable().optional(),
    assistPlayerId: z.string().uuid().nullable().optional(),
    /** Elapsed seconds into the period when the goal was scored. */
    timestamp: z.number().int().nonnegative().optional(),
    /** Optional Parent Hub CDN purge tag. */
    teamSlug: z.string().nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.scorerId === undefined &&
      value.assistPlayerId === undefined &&
      value.timestamp === undefined
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provide scorerId, assistPlayerId, and/or timestamp',
      })
    }
    if (
      value.scorerId &&
      value.assistPlayerId &&
      value.scorerId === value.assistPlayerId
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'assistPlayerId cannot equal scorerId',
        path: ['assistPlayerId'],
      })
    }
  })

export type UpdateGoalInput = z.infer<typeof UpdateGoalInputSchema>

/** Bring an out player onto the bench, or mark a benched player out. */
export const AbsenceReasonSchema = z.enum(['injured', 'left_early'])

export const LogAvailabilityInputSchema = z
  .object({
    matchId: z.string().uuid(),
    playerId: z.string().uuid(),
    attending: z.boolean(),
    /** Omitted or null when they are out with no reason, or when bringing them in. */
    reason: AbsenceReasonSchema.nullable().optional(),
    /** Banked seconds when marking out, so a just-finished stint is not dropped. */
    totalSecondsPlayed: z.number().nonnegative().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.attending && value.reason) {
      ctx.addIssue({
        code: 'custom',
        message: 'reason is only set when marking a player out',
        path: ['reason'],
      })
    }
  })

export type LogAvailabilityInput = z.infer<typeof LogAvailabilityInputSchema>

export const BASKETBALL_PLAYS = ['points_2', 'points_3', 'ft_make', 'ft_miss', 'foul'] as const

export const BasketballPlaySchema = z.enum(BASKETBALL_PLAYS)

export type BasketballPlayName = z.infer<typeof BasketballPlaySchema>

/** Our made basket or opponent score. Free-throw misses and fouls do not change the score. */
export function basketballPlayPoints(play: BasketballPlayName): number {
  switch (play) {
    case 'points_2':
      return 2
    case 'points_3':
      return 3
    case 'ft_make':
      return 1
    case 'ft_miss':
    case 'foul':
      return 0
  }
}

export const LogScoringPlayInputSchema = z
  .object({
    matchId: z.string().uuid(),
    play: BasketballPlaySchema,
    side: z.enum(['us', 'opponent']),
    playerId: z.string().uuid().nullable().optional(),
    assistPlayerId: z.string().uuid().nullable().optional(),
    timestamp: z.number().int().finite(),
    /** 1-based quarter, or 5 for overtime. Stored in event notes. */
    periodIndex: z.number().int().min(1).max(5),
    homeScoreBefore: z.number().int().nonnegative(),
    awayScoreBefore: z.number().int().nonnegative(),
    onFieldPlayerIds: z.array(z.string().uuid()).default([]),
    teamName: z.string().catch('Home'),
    opponent: z.string().catch('Opponent'),
    teamSlug: z.string().nullable().optional(),
    /** Personal fouls already charged to this player before this whistle. */
    foulCountBefore: z.number().int().nonnegative().default(0),
    totalSecondsPlayed: z.number().nonnegative().optional(),
    isOnCourt: z.boolean().optional().default(false),
  })
  .superRefine((value, ctx) => {
    if (value.side === 'us' && value.play !== 'foul' && !value.playerId && value.play !== 'ft_miss') {
      ctx.addIssue({
        code: 'custom',
        message: 'playerId is required for our baskets and free throws',
        path: ['playerId'],
      })
    }
    if (value.side === 'us' && (value.play === 'points_2' || value.play === 'points_3' || value.play === 'ft_make' || value.play === 'ft_miss') && !value.playerId) {
      ctx.addIssue({
        code: 'custom',
        message: 'playerId is required for our scoring plays',
        path: ['playerId'],
      })
    }
    if (value.side === 'us' && value.play === 'foul' && !value.playerId) {
      ctx.addIssue({
        code: 'custom',
        message: 'playerId is required for our fouls',
        path: ['playerId'],
      })
    }
    if (
      value.assistPlayerId &&
      value.playerId &&
      value.assistPlayerId === value.playerId
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'assistPlayerId cannot equal playerId',
        path: ['assistPlayerId'],
      })
    }
  })

export type LogScoringPlayInput = z.infer<typeof LogScoringPlayInputSchema>

export type MatchActionOk<T extends Record<string, unknown> = Record<string, never>> = {
  ok: true
} & T

export type MatchActionErr = {
  ok: false
  error: string
  code?: string
}

export type MatchActionResult<T extends Record<string, unknown> = Record<string, never>> =
  | MatchActionOk<T>
  | MatchActionErr

export function matchActionError(error: string, code?: string): MatchActionErr {
  return code ? { ok: false, error, code } : { ok: false, error }
}

/** Throw if a match API result failed — use inside optimistic `run` work. */
export function assertMatchActionOk<T extends Record<string, unknown>>(
  result: MatchActionResult<T>,
): asserts result is MatchActionOk<T> {
  if (!result.ok) {
    throw new Error(result.error || 'Match action failed')
  }
}
