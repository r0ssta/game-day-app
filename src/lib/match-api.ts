import { AUTH_RECONNECT_TOAST, ensureFreshSession } from '@/lib/auth-session'
import { logSystemActivity } from '@/lib/audit-log'
import type {
  EndRegulationInput,
  FinalizePkInput,
  FinalizeReviewInput,
  LogCardInput,
  LogFormationInput,
  LogGoalInput,
  LogScoringPlayInput,
  LogPeriodInput,
  LogPkAttemptInput,
  UpdatePkAttemptInput,
  LogAvailabilityInput,
  LogSubstitutionInput,
  LogTeamEventInput,
  RemoveGoalInput,
  RemoveLastGoalInput,
  UpdateGoalInput,
  MatchActionResult,
} from '@/schemas/match-actions'

export const RATE_LIMITED_TOAST =
  'Slow down — too many match updates. Try again in a few seconds.'

export function formatMatchWriteError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message === AUTH_RECONNECT_TOAST) {
    return AUTH_RECONNECT_TOAST
  }
  if (
    err instanceof Error &&
    (err.message === RATE_LIMITED_TOAST || /too many requests/i.test(err.message))
  ) {
    return RATE_LIMITED_TOAST
  }
  return fallback
}

async function accessToken(): Promise<string> {
  const refreshed = await ensureFreshSession()
  if (!refreshed.ok) throw new Error(AUTH_RECONNECT_TOAST)
  return refreshed.accessToken
}

async function postMatchAction<T extends Record<string, unknown>>(
  path: string,
  body: unknown,
): Promise<MatchActionResult<T>> {
  const token = await accessToken()
  const response = await fetch(path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  let payload: MatchActionResult<T> | null = null
  try {
    payload = (await response.json()) as MatchActionResult<T>
  } catch {
    payload = null
  }

  if (!response.ok) {
    if (response.status === 429) {
      return {
        ok: false,
        error: RATE_LIMITED_TOAST,
        code: 'rate_limited',
      }
    }
    const code =
      payload && 'code' in payload && typeof payload.code === 'string'
        ? payload.code
        : undefined
    return {
      ok: false,
      error:
        payload && 'error' in payload && payload.error
          ? String(payload.error)
          : `Request failed (${response.status})`,
      code,
    }
  }

  if (!payload || typeof payload !== 'object') {
    return { ok: false, error: 'Empty response from match API' }
  }

  return payload
}

export async function apiLogTeamEvent(
  input: LogTeamEventInput,
): Promise<MatchActionResult<{ eventType: string; pairedShot: boolean; deduped?: boolean }>> {
  return postMatchAction('/api/match/log-team-event', input)
}

export async function apiLogScoringPlay(
  input: LogScoringPlayInput,
): Promise<
  MatchActionResult<{
    homeScore: number
    awayScore: number
    points: number
    foulOut: boolean
    deduped?: boolean
  }>
> {
  return postMatchAction('/api/match/log-scoring-play', input)
}

export async function apiLogGoal(
  input: LogGoalInput,
): Promise<
  MatchActionResult<{
    homeScore: number
    awayScore: number
    eventType: string
    deduped?: boolean
  }>
> {
  return postMatchAction('/api/match/log-goal', input)
}

export async function apiLogCard(
  input: LogCardInput,
): Promise<
  MatchActionResult<{ isSecondYellow: boolean; issueRed: boolean; deduped?: boolean }>
> {
  return postMatchAction('/api/match/log-card', input)
}

export async function apiLogFormation(
  input: LogFormationInput,
): Promise<MatchActionResult<{ kind: LogFormationInput['kind'] }>> {
  return postMatchAction('/api/match/log-formation', input)
}

export async function apiLogAvailability(
  input: LogAvailabilityInput,
): Promise<MatchActionResult<{ attending: boolean }>> {
  return postMatchAction('/api/match/log-availability', input)
}

export async function apiLogSubstitution(
  input: LogSubstitutionInput,
): Promise<MatchActionResult<{ kind: LogSubstitutionInput['kind'] }>> {
  return postMatchAction('/api/match/log-substitution', input)
}

export async function apiLogPeriod(
  input: LogPeriodInput,
): Promise<MatchActionResult<{ kind: LogPeriodInput['kind']; period: number }>> {
  const result = await postMatchAction<{ kind: LogPeriodInput['kind']; period: number }>(
    '/api/match/log-period',
    input,
  )
  if (result.ok && input.kind === 'start' && input.period === 1) {
    void logSystemActivity({
      actionType: 'match_started',
      metadata: {
        matchId: input.matchId,
        opponent: input.opponent,
        teamName: input.teamName,
      },
    })
  }
  return result
}

export async function apiLogPkAttempt(
  input: LogPkAttemptInput,
): Promise<MatchActionResult<{ eventId: string; homePkScore: number; awayPkScore: number }>> {
  return postMatchAction('/api/match/log-pk-attempt', input)
}

export async function apiUpdatePkAttempt(
  input: UpdatePkAttemptInput,
): Promise<
  MatchActionResult<{ action: 'swap' | 'clear'; homePkScore: number; awayPkScore: number }>
> {
  return postMatchAction('/api/match/update-pk-attempt', input)
}

export async function apiEndRegulation(
  input: EndRegulationInput,
): Promise<
  MatchActionResult<{
    status: string
    enterPenaltyShootout: boolean
    enterExtraTime?: boolean
    advanceExtraTime?: boolean
    extraTimeHalfMinutes?: number | null
  }>
> {
  const result = await postMatchAction<{
    status: string
    enterPenaltyShootout: boolean
    enterExtraTime?: boolean
    advanceExtraTime?: boolean
    extraTimeHalfMinutes?: number | null
  }>('/api/match/end-regulation', input)
  if (result.ok && !input.enterExtraTime && !input.advanceExtraTime) {
    void logSystemActivity({
      actionType: 'match_completed',
      metadata: {
        matchId: input.matchId,
        opponent: input.opponent ?? null,
        homeScore: input.homeScore ?? null,
        awayScore: input.awayScore ?? null,
        viaPenalties: Boolean(input.enterPenaltyShootout),
      },
    })
  }
  return result
}

export async function apiFinalizePk(
  input: FinalizePkInput,
): Promise<MatchActionResult<{ status: string; pkWinnerIsUs: boolean }>> {
  return postMatchAction('/api/match/finalize-pk', input)
}

export async function apiFinalizeReview(
  input: FinalizeReviewInput,
  audit?: {
    teamId?: string | null
    teamName?: string | null
    opponent?: string | null
    homeScore?: number | null
    awayScore?: number | null
  } | false,
): Promise<MatchActionResult<{ status: string }>> {
  const result = await postMatchAction<{ status: string }>('/api/match/finalize-review', input)
  if (result.ok && audit) {
    void logSystemActivity({
      actionType: 'match_recap_completed',
      teamId: audit.teamId ?? null,
      metadata: {
        matchId: input.matchId,
        teamName: audit.teamName ?? null,
        opponent: audit.opponent ?? null,
        homeScore: audit.homeScore ?? null,
        awayScore: audit.awayScore ?? null,
      },
    })
  }
  return result
}

export async function apiRemoveLastGoal(
  input: RemoveLastGoalInput,
): Promise<
  MatchActionResult<{
    homeScore: number
    awayScore: number
    removedPairedShot: boolean
    eventType: string
  }>
> {
  return postMatchAction('/api/match/remove-last-goal', input)
}

export async function apiRemoveGoal(
  input: RemoveGoalInput,
): Promise<
  MatchActionResult<{
    homeScore: number
    awayScore: number
    removedPairedShot: boolean
    eventType: string
    side: 'home' | 'away'
    reason: string
  }>
> {
  return postMatchAction('/api/match/remove-goal', input)
}

export async function apiUpdateGoal(
  input: UpdateGoalInput,
): Promise<
  MatchActionResult<{
    eventId: string
    scorerId: string | null
    assistPlayerId: string | null
    timestamp: number
    updatedPairedShot?: boolean
  }>
> {
  return postMatchAction('/api/match/update-goal', input)
}
