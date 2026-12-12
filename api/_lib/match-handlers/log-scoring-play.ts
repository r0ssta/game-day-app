import type { VercelRequest, VercelResponse } from '@vercel/node'
import { corsPreflight, parseJsonBody, requireStaffSession } from '../auth.js'
import { requireMatchAccess } from '../match-access.js'
import {
  basketballPlayPoints,
  LogScoringPlayInputSchema,
} from '../match-action-schemas.js'
import { reportApiError } from '../sentry.js'
import { buildBasketballScorePush } from '../push-copy.js'
import { queueTeamWebPush } from '../send-web-push.js'
import { isDuplicateLiveEvent } from '../live-event-dedupe.js'
import { type MatchEventInsert, runMatchWrites } from '../match-writes.js'

const FOUL_OUT_AT = 5

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    corsPreflight(res)
    return res.status(200).end()
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' })
  }
  corsPreflight(res)

  try {
    const auth = await requireStaffSession(req)
    if ('error' in auth) {
      return res.status(auth.status).json({ ok: false, error: auth.error })
    }

    const parsed = LogScoringPlayInputSchema.safeParse(parseJsonBody(req))
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Invalid payload',
        code: 'validation_error',
        details: parsed.error.flatten(),
      })
    }

    const input = parsed.data
    const access = await requireMatchAccess(auth.supabase, input.matchId)
    if ('error' in access) {
      return res.status(access.status).json({ ok: false, error: access.error })
    }

    const { data: team, error: teamError } = await auth.supabase
      .from('teams')
      .select('sport, format')
      .eq('id', access.match.team_id)
      .maybeSingle()
    if (teamError) throw teamError
    const basketball =
      team?.sport === 'basketball' || team?.format === '5v5'
    if (!basketball) {
      return res.status(400).json({
        ok: false,
        error: 'Scoring plays are only for basketball teams',
      })
    }

    const points = basketballPlayPoints(input.play)
    const ourSide = input.side === 'us'
    const playerId = ourSide ? (input.playerId ?? null) : null
    const notes = `${input.side}|${input.periodIndex}`
    const foulOut =
      input.play === 'foul' &&
      ourSide &&
      Boolean(playerId) &&
      input.foulCountBefore + 1 >= FOUL_OUT_AT

    if (
      await isDuplicateLiveEvent(auth.supabase, {
        matchId: input.matchId,
        eventType: input.play,
        playerId,
        eventNotes: notes,
      })
    ) {
      const { data: latest } = await auth.supabase
        .from('matches')
        .select('home_score, away_score')
        .eq('id', input.matchId)
        .maybeSingle()
      return res.status(200).json({
        ok: true,
        deduped: true,
        homeScore: latest?.home_score ?? access.match.home_score,
        awayScore: latest?.away_score ?? access.match.away_score,
        points: 0,
        foulOut: false,
      })
    }

    const nextHome = ourSide ? input.homeScoreBefore + points : input.homeScoreBefore
    const nextAway = ourSide ? input.awayScoreBefore : input.awayScoreBefore + points
    const plusMinusDelta = ourSide ? points : -points

    await runMatchWrites(auth.supabase, input.matchId, async (tx) => {
      const events: MatchEventInsert[] = [
        {
          match_id: input.matchId,
          player_id: playerId,
          event_type: input.play,
          timestamp: input.timestamp,
          event_notes: notes,
          assist_player_id:
            ourSide && playerId && points > 0 && input.play !== 'ft_make'
              ? (input.assistPlayerId ?? null)
              : null,
          is_pk: false,
        },
      ]
      if (foulOut && playerId && input.isOnCourt) {
        events.push({
          match_id: input.matchId,
          player_id: playerId,
          event_type: 'sub_out',
          timestamp: input.timestamp,
          event_notes: 'foul_out',
          is_pk: false,
        })
      }
      await tx.insertEvents(events)
      if (points !== 0) {
        await Promise.all([
          tx.updateMatch({ home_score: nextHome, away_score: nextAway }),
          tx.bumpOnFieldPlusMinus(input.onFieldPlayerIds, plusMinusDelta),
        ])
      }
      if (foulOut && playerId) {
        const statsUpdate: Record<string, unknown> = {
          is_sent_off: true,
          match_status: 'bench',
          subbed_in_at: null,
        }
        if (typeof input.totalSecondsPlayed === 'number') {
          statsUpdate.total_seconds_played = input.totalSecondsPlayed
          statsUpdate.total_minutes = input.totalSecondsPlayed / 60
        }
        await tx.updatePlayerStats(playerId, statsUpdate)
      }
    })

    if (!access.match.is_test && points > 0 && (input.play === 'points_2' || input.play === 'points_3' || input.play === 'ft_make')) {
      const push = buildBasketballScorePush({
        teamName: input.teamName.trim() || 'Home',
        opponent: input.opponent,
        play: input.play,
        side: input.side,
        homeScore: nextHome,
        awayScore: nextAway,
      })
      const hubPath = input.teamSlug
        ? `/hub/${encodeURIComponent(input.teamSlug)}`
        : '/'
      await queueTeamWebPush(auth.supabase, {
        teamId: access.match.team_id,
        matchId: input.matchId,
        title: push.title,
        body: push.body,
        url: hubPath,
        tag: `bball-${input.matchId}-${input.play}-${nextHome}-${nextAway}-${input.timestamp}`,
        eventType: input.play,
      })
    }

    return res.status(200).json({
      ok: true,
      homeScore: nextHome,
      awayScore: nextAway,
      points,
      foulOut,
    })
  } catch (err) {
    await reportApiError('[api/match/log-scoring-play]', err)
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to log scoring play',
    })
  }
}
