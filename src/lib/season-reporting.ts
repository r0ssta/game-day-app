import { formatMatchDisplayDateTime } from '@/lib/match-schedule'
import { formatOpponentWithVenue, resolveMatchLocationType } from '@/lib/match-location'
import { formatPlayerFullName } from '@/lib/player-names'
import { displayMatchPosition } from '@/lib/positions'
import {
  aggregatePlayerRecaps,
  formatAverageRatingLabel,
  formatRecapMinutes,
  isOverallReviewPosition,
  OVERALL_REVIEW_POSITION,
  resolvePlayerPositions,
} from '@/lib/match-recap'
import {
  clampPlayerRating,
  DEFAULT_PLAYER_RATING,
  legacyImpactScoreToRating,
  type PlayerRating,
} from '@/lib/player-rating'
import { includeInMatchRecord } from '@/lib/match-availability'
import { allocateSecondsByRole } from '@/lib/play-time'
import { aggregateBasketballBox } from '@/lib/basketball'
import { computeMatchPlusMinus } from '@/lib/plus-minus'
import {
  computeLineupCombinationAnalytics,
  mergeLineupCombinationAnalytics,
  type LineupCombinationAnalytics,
} from '@/lib/lineup-analytics'
import {
  fetchCompletedMatchesByTeamId,
  fetchMatchEventsByMatchIds,
  fetchMatchReviewsByMatchIds,
  fetchMatchStatsByMatchIds,
  groupRowsByMatchId,
  rebuildMatchPlayers,
} from '@/lib/supabase-api'
import { matchResultBucket } from '@/lib/penalty-kicks'
import { mergeShotTypeCounts, type ShotTypeCounts } from '@/lib/shot-reporting'
import type { DbMatch } from '@/types/database'
import type { RosterPlayer } from '@/types/match'

export type SeasonRecord = {
  wins: number
  losses: number
  draws: number
  goalsFor: number
  goalsAgainst: number
  matchesPlayed: number
}

export type PlayerPositionRatingStats = {
  position: string
  matchCount: number
  ratingSum: number
  ratingSampleSize: number
  averageRating: number | null
  /** Share of ratings that are 4 or 5. */
  highRatingPercent: number
}

export type PlayerMatchLog = {
  matchId: string
  opponent: string
  venueLabel: string
  dateLabel: string
  minutes: number
  goals: number
  assists: number
  shots: number
  shotsByType: ShotTypeCounts
  yellowCards: number
  redCards: number
  plusMinus: number
  overallRating: { rating: PlayerRating; notes: string }
  positionRatings: Array<{ position: string; rating: PlayerRating; notes: string }>
  positions: string[]
}

export type PlayerSeasonStats = {
  playerId: string
  matchesPlayed: number
  /** Cumulative seconds on the pitch. Named for the original minutes field. */
  totalMinutes: number
  averageMinutesPerMatch: number
  firstHalfStarts: number
  secondHalfStarts: number
  firstHalfSeconds: number
  secondHalfSeconds: number
  averageFirstHalfSeconds: number
  averageSecondHalfSeconds: number
  fieldSeconds: number
  gkSeconds: number
  fieldPercent: number | null
  gkPercent: number | null
  goals: number
  assists: number
  shots: number
  shotsByType: ShotTypeCounts
  yellowCards: number
  redCards: number
  /** Basketball points. Stays 0 for soccer. */
  points: number
  /** Basketball personal fouls. Stays 0 for soccer. */
  fouls: number
  plusMinus: number
  positionsPlayed: string[]
  primaryPositionPlayed: string
  secondaryPositionPlayed: string
  ratingSum: number
  ratingSampleSize: number
  averageOverallRating: number | null
  positionBreakdown: PlayerPositionRatingStats[]
  feedbackHistory: Array<{
    matchId: string
    opponent: string
    dateLabel: string
    position: string
    rating: PlayerRating
    notes: string
  }>
  matchLogs: PlayerMatchLog[]
}

export type SeasonReportData = {
  matches: DbMatch[]
  seasonRecord: SeasonRecord
  playerStats: Map<string, PlayerSeasonStats>
  lineupAnalytics: LineupCombinationAnalytics
}

export function emptySeasonReportData(): SeasonReportData {
  return {
    matches: [],
    seasonRecord: {
      wins: 0,
      losses: 0,
      draws: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      matchesPlayed: 0,
    },
    playerStats: new Map(),
    lineupAnalytics: { topPairs: [], topFormations: [], positionEfficiency: [] },
  }
}

export function computeSeasonRecord(matches: DbMatch[]): SeasonRecord {
  let wins = 0
  let losses = 0
  let draws = 0
  let goalsFor = 0
  let goalsAgainst = 0

  for (const match of matches) {
    goalsFor += match.home_score
    goalsAgainst += match.away_score
    const result = matchResultBucket(match)
    if (result === 'win') wins++
    else if (result === 'loss') losses++
    else draws++
  }

  return {
    wins,
    losses,
    draws,
    goalsFor,
    goalsAgainst,
    matchesPlayed: matches.length,
  }
}

export function formatSeasonRecordSummary(record: SeasonRecord): string {
  const parts = [
    `Overall Record: ${record.wins} Wins - ${record.losses} Losses - ${record.draws} Draws`,
    `Goals For: ${record.goalsFor}`,
    `Goals Against: ${record.goalsAgainst}`,
  ]
  return parts.join(' | ')
}

/** Games the player was in. Absences and pre-game injuries stay out of the averages. */
export function countsAsGamePlayed(stat: {
  attending: boolean
  total_seconds_played?: number | null
}): boolean {
  return includeInMatchRecord({
    attending: stat.attending,
    totalSecondsPlayed: stat.total_seconds_played ?? 0,
  })
}

export function roleSplitPercents(
  fieldSeconds: number,
  gkSeconds: number,
): { fieldPercent: number | null; gkPercent: number | null } {
  const field = Math.max(0, fieldSeconds)
  const gk = Math.max(0, gkSeconds)
  const total = field + gk
  if (total <= 0) return { fieldPercent: null, gkPercent: null }
  const fieldPercent = Math.round((field / total) * 100)
  return { fieldPercent, gkPercent: 100 - fieldPercent }
}

export function formatRoleSplit(
  fieldPercent: number | null,
  gkPercent: number | null,
): string {
  if (fieldPercent == null || gkPercent == null) return '—'
  if (fieldPercent === 100) return 'Field 100%'
  if (gkPercent === 100) return 'GK 100%'
  return `Field ${fieldPercent}% · GK ${gkPercent}%`
}

export function refreshPlayingTimeAverages(entry: PlayerSeasonStats): void {
  const games = entry.matchesPlayed
  entry.averageMinutesPerMatch = games > 0 ? Math.round(entry.totalMinutes / games) : 0
  entry.averageFirstHalfSeconds = games > 0 ? Math.round(entry.firstHalfSeconds / games) : 0
  entry.averageSecondHalfSeconds = games > 0 ? Math.round(entry.secondHalfSeconds / games) : 0
  const split = roleSplitPercents(entry.fieldSeconds, entry.gkSeconds)
  entry.fieldPercent = split.fieldPercent
  entry.gkPercent = split.gkPercent
}

export function emptyPlayerSeasonStats(playerId: string): PlayerSeasonStats {
  return {
    playerId,
    matchesPlayed: 0,
    totalMinutes: 0,
    averageMinutesPerMatch: 0,
    firstHalfStarts: 0,
    secondHalfStarts: 0,
    firstHalfSeconds: 0,
    secondHalfSeconds: 0,
    averageFirstHalfSeconds: 0,
    averageSecondHalfSeconds: 0,
    fieldSeconds: 0,
    gkSeconds: 0,
    fieldPercent: null,
    gkPercent: null,
    goals: 0,
    assists: 0,
    shots: 0,
    shotsByType: {},
    yellowCards: 0,
    redCards: 0,
    points: 0,
    fouls: 0,
    plusMinus: 0,
    positionsPlayed: [],
    primaryPositionPlayed: '—',
    secondaryPositionPlayed: '—',
    ratingSum: 0,
    ratingSampleSize: 0,
    averageOverallRating: null,
    positionBreakdown: [],
    feedbackHistory: [],
    matchLogs: [],
  }
}

function incrementPositionCount(counts: Map<string, number>, position: string) {
  const key = displayMatchPosition(position)
  if (!key || key === '—') return
  counts.set(key, (counts.get(key) ?? 0) + 1)
}

function topPositions(counts: Map<string, number>): [string, string] {
  const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1])
  return [sorted[0]?.[0] ?? '—', sorted[1]?.[0] ?? '—']
}

function highRatingPercent(sampleSize: number, highCount: number): number {
  return sampleSize > 0 ? Math.round((highCount / sampleSize) * 100) : 0
}

function ensurePositionBreakdown(
  map: Map<string, PlayerPositionRatingStats & { highCount?: number }>,
  position: string,
): PlayerPositionRatingStats & { highCount: number } {
  const existing = map.get(position)
  if (existing) {
    return existing as PlayerPositionRatingStats & { highCount: number }
  }

  const created: PlayerPositionRatingStats & { highCount: number } = {
    position,
    matchCount: 0,
    ratingSum: 0,
    ratingSampleSize: 0,
    averageRating: null,
    highRatingPercent: 0,
    highCount: 0,
  }
  map.set(position, created)
  return created
}

function reviewRatingFromRow(review: {
  rating?: number | null
  impact_score?: number | null
}): PlayerRating {
  if (typeof review.rating === 'number') return clampPlayerRating(review.rating)
  if (typeof review.impact_score === 'number') {
    return legacyImpactScoreToRating(review.impact_score)
  }
  return DEFAULT_PLAYER_RATING
}

export async function loadSeasonReport(
  teamId: string,
  roster: RosterPlayer[],
): Promise<SeasonReportData> {
  const matches = await fetchCompletedMatchesByTeamId(teamId)
  const seasonRecord = computeSeasonRecord(matches)
  const playerStats = new Map<string, PlayerSeasonStats>(
    roster.map((player) => [player.id, emptyPlayerSeasonStats(player.id)]),
  )
  const positionCounts = new Map<string, Map<string, number>>()
  const positionBreakdownMaps = new Map<string, Map<string, PlayerPositionRatingStats>>()
  const ratedMatchesByPosition = new Map<string, Map<string, Set<string>>>()

  for (const player of roster) {
    positionCounts.set(player.id, new Map())
    positionBreakdownMaps.set(player.id, new Map())
    ratedMatchesByPosition.set(player.id, new Map())
  }

  const lineupChunks: LineupCombinationAnalytics[] = []
  const matchIds = matches.map((match) => match.id)
  const [allEvents, allStats, allReviews] = await Promise.all([
    fetchMatchEventsByMatchIds(matchIds),
    fetchMatchStatsByMatchIds(matchIds),
    fetchMatchReviewsByMatchIds(matchIds),
  ])
  const eventsByMatch = groupRowsByMatchId(allEvents)
  const statsByMatch = groupRowsByMatchId(allStats)
  const reviewsByMatch = groupRowsByMatchId(allReviews)

  await Promise.all(
    matches.map(async (match) => {
      const { dateLabel } = formatMatchDisplayDateTime(match)
      const venueLabel = formatOpponentWithVenue(
        match.opponent,
        resolveMatchLocationType(match),
      )

      const events = eventsByMatch.get(match.id) ?? []
      const stats = statsByMatch.get(match.id) ?? []
      const reviews = reviewsByMatch.get(match.id) ?? []

      const matchPlayers = rebuildMatchPlayers(roster, stats)
      const playersById = new Map(matchPlayers.map((player) => [player.id, player]))
      const eventStats = aggregatePlayerRecaps(events, match.half_length * 60, playersById)
      const firstHalfStarterIds = stats
        .filter((row) => row.is_first_half_starter)
        .map((row) => row.player_id)
      const basketballBox = aggregateBasketballBox(events)
      const plusMinusLedger = computeMatchPlusMinus(events, match.half_length * 60, {
        firstHalfStarterIds,
      })
      lineupChunks.push(
        computeLineupCombinationAnalytics(events, match.half_length * 60, roster, {
          firstHalfStarterIds,
        }),
      )
      const reviewsByPlayerPosition = new Map<
        string,
        Array<{ position: string; rating: PlayerRating; notes: string }>
      >()

      for (const review of reviews) {
        const position = review.position?.trim() || 'Overall'
        const payload = {
          position,
          rating: reviewRatingFromRow(review),
          notes: review.review_notes ?? '',
        }
        const bucket = reviewsByPlayerPosition.get(review.player_id) ?? []
        bucket.push(payload)
        reviewsByPlayerPosition.set(review.player_id, bucket)
      }

      for (const stat of stats) {
        if (!countsAsGamePlayed(stat)) continue

        const entry = playerStats.get(stat.player_id)
        if (!entry) continue

        const player = matchPlayers.find((p) => p.id === stat.player_id)
        const recap = eventStats.get(stat.player_id)
        const minutes = recap?.totalSeconds ?? stat.total_seconds_played ?? 0
        let fieldSeconds = recap?.fieldSeconds ?? 0
        let gkSeconds = recap?.gkSeconds ?? 0
        if (fieldSeconds + gkSeconds === 0 && minutes > 0) {
          const allocated = allocateSecondsByRole(
            minutes,
            player?.matchPosition ?? stat.match_position,
          )
          fieldSeconds = allocated.fieldSecondsPlayed
          gkSeconds = allocated.gkSecondsPlayed
        }
        const goals = recap?.goals ?? 0
        const assists = recap?.assists ?? 0
        const shots = recap?.shots ?? 0
        const shotsByType = recap?.shotsByType ?? {}
        const yellowCards = recap?.yellowCards ?? 0
        const redCards = recap?.redCards ?? 0
        const positions =
          player && recap
            ? resolvePlayerPositions(recap, player)
            : recap && recap.positions.length > 0
              ? recap.positions
              : [displayMatchPosition(stat.match_position)]

        const savedReviews = reviewsByPlayerPosition.get(stat.player_id) ?? []
        const overallReview =
          savedReviews.find((review) => isOverallReviewPosition(review.position)) ??
          (savedReviews.length === 1 ? savedReviews[0] : null) ?? {
            position: OVERALL_REVIEW_POSITION,
            rating: legacyImpactScoreToRating(stat.impact_score),
            notes: '',
          }
        const roleReviews = savedReviews.filter((review) => !isOverallReviewPosition(review.position))

        entry.matchesPlayed += 1
        entry.totalMinutes += minutes
        entry.firstHalfSeconds += recap?.firstHalfSeconds ?? 0
        entry.secondHalfSeconds += recap?.secondHalfSeconds ?? 0
        entry.fieldSeconds += fieldSeconds
        entry.gkSeconds += gkSeconds
        if (stat.is_first_half_starter) entry.firstHalfStarts += 1
        if (stat.is_second_half_starter) entry.secondHalfStarts += 1
        entry.goals += goals
        entry.assists += assists
        entry.shots += shots
        mergeShotTypeCounts(entry.shotsByType, shotsByType)
        entry.yellowCards += yellowCards
        entry.redCards += redCards
        const basketballLine = basketballBox.get(stat.player_id)
        entry.points += basketballLine?.points ?? 0
        entry.fouls += basketballLine?.fouls ?? 0
        entry.plusMinus += plusMinusLedger.get(stat.player_id) ?? stat.plus_minus ?? 0
        entry.ratingSum += overallReview.rating
        entry.ratingSampleSize += 1

        const posMap = positionCounts.get(stat.player_id)!
        for (const position of positions) {
          incrementPositionCount(posMap, position)
        }

        const breakdownMap = positionBreakdownMaps.get(stat.player_id)!
        const ratedMatches = ratedMatchesByPosition.get(stat.player_id)!

        for (const rating of roleReviews) {
          const breakdown = ensurePositionBreakdown(breakdownMap, rating.position)
          breakdown.ratingSum += rating.rating
          breakdown.ratingSampleSize += 1
          if (rating.rating >= 4) breakdown.highCount += 1

          const seenMatches = ratedMatches.get(rating.position) ?? new Set<string>()
          if (!seenMatches.has(match.id)) {
            seenMatches.add(match.id)
            ratedMatches.set(rating.position, seenMatches)
            breakdown.matchCount += 1
          }

          if (rating.notes.trim()) {
            entry.feedbackHistory.push({
              matchId: match.id,
              opponent: match.opponent.trim() || 'Opponent',
              dateLabel,
              position: rating.position,
              rating: rating.rating,
              notes: rating.notes.trim(),
            })
          }
        }

        if (overallReview.notes.trim()) {
          entry.feedbackHistory.push({
            matchId: match.id,
            opponent: match.opponent.trim() || 'Opponent',
            dateLabel,
            position: OVERALL_REVIEW_POSITION,
            rating: overallReview.rating,
            notes: overallReview.notes.trim(),
          })
        }

        entry.matchLogs.push({
          matchId: match.id,
          opponent: match.opponent.trim() || 'Opponent',
          venueLabel,
          dateLabel,
          minutes,
          goals,
          assists,
          shots,
          shotsByType,
          yellowCards,
          redCards,
          plusMinus: plusMinusLedger.get(stat.player_id) ?? stat.plus_minus ?? 0,
          overallRating: {
            rating: overallReview.rating,
            notes: overallReview.notes,
          },
          positionRatings: roleReviews,
          positions,
        })
      }
    }),
  )

  for (const entry of playerStats.values()) {
    refreshPlayingTimeAverages(entry)

    const posMap = positionCounts.get(entry.playerId) ?? new Map()
    const [primary, secondary] = topPositions(posMap)
    entry.primaryPositionPlayed = primary
    entry.secondaryPositionPlayed = secondary
    entry.positionsPlayed = [...posMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name)

    entry.averageOverallRating =
      entry.ratingSampleSize > 0 ? entry.ratingSum / entry.ratingSampleSize : null

    const breakdownMap = positionBreakdownMaps.get(entry.playerId) ?? new Map()
    entry.positionBreakdown = [...breakdownMap.values()]
      .map((item) => {
        const withHigh = item as PlayerPositionRatingStats & { highCount?: number }
        const highCount = withHigh.highCount ?? 0
        return {
          position: item.position,
          matchCount: item.matchCount,
          ratingSum: item.ratingSum,
          ratingSampleSize: item.ratingSampleSize,
          averageRating:
            item.ratingSampleSize > 0 ? item.ratingSum / item.ratingSampleSize : null,
          highRatingPercent: highRatingPercent(item.ratingSampleSize, highCount),
        }
      })
      .sort((a, b) => b.matchCount - a.matchCount || a.position.localeCompare(b.position))
  }

  const mergedLineup = mergeLineupCombinationAnalytics(lineupChunks)
  const positionEfficiency = buildPositionEfficiencyFromPlayerStats(roster, playerStats)

  return {
    matches,
    seasonRecord,
    playerStats,
    lineupAnalytics: {
      ...mergedLineup,
      positionEfficiency,
    },
  }
}

function buildPositionEfficiencyFromPlayerStats(
  roster: RosterPlayer[],
  playerStats: Map<string, PlayerSeasonStats>,
) {
  const buckets = new Map<
    string,
    {
      plusMinus: number
      ratingSum: number
      ratingSampleSize: number
      highCount: number
      players: Set<string>
      goals: number
      assists: number
    }
  >()

  for (const player of roster) {
    const stats = playerStats.get(player.id)
    if (!stats || stats.matchesPlayed === 0) continue

    const positions =
      stats.positionsPlayed.length > 0
        ? stats.positionsPlayed
        : stats.primaryPositionPlayed !== '—'
          ? [stats.primaryPositionPlayed]
          : []

    if (positions.length === 0) continue

    const share = 1 / positions.length
    const highShare =
      stats.ratingSampleSize > 0
        ? (stats.matchLogs.filter((log) => log.overallRating.rating >= 4).length /
            stats.ratingSampleSize) *
          share
        : 0
    for (const position of positions) {
      const bucket = buckets.get(position) ?? {
        plusMinus: 0,
        ratingSum: 0,
        ratingSampleSize: 0,
        highCount: 0,
        players: new Set<string>(),
        goals: 0,
        assists: 0,
      }
      bucket.plusMinus += stats.plusMinus * share
      bucket.ratingSum += stats.ratingSum * share
      bucket.ratingSampleSize += stats.ratingSampleSize * share
      bucket.highCount += highShare * stats.ratingSampleSize
      bucket.players.add(player.id)
      bucket.goals += stats.goals * share
      bucket.assists += stats.assists * share
      buckets.set(position, bucket)
    }
  }

  return [...buckets.entries()]
    .map(([position, bucket]) => {
      const rated = bucket.ratingSampleSize
      return {
        position,
        plusMinus: Math.round(bucket.plusMinus * 10) / 10,
        positivePercent: rated > 0 ? Math.round((bucket.highCount / rated) * 100) : 0,
        players: bucket.players.size,
        goals: Math.round(bucket.goals * 10) / 10,
        assists: Math.round(bucket.assists * 10) / 10,
      }
    })
    .sort((a, b) => b.plusMinus - a.plusMinus || b.positivePercent - a.positivePercent)
}

export function getPlayerFromRoster(roster: RosterPlayer[], playerId: string) {
  return roster.find((player) => player.id === playerId) ?? null
}

export function formatPlayerSeasonHeader(player: RosterPlayer, stats: PlayerSeasonStats) {
  return {
    name: formatPlayerFullName(player.firstName, player.lastName),
    jersey: player.number,
    rosterPrimary: player.primaryPosition,
    rosterSecondary: player.secondaryPosition,
    avgMinutesLabel: formatRecapMinutes(stats.averageMinutesPerMatch),
    totalMinutesLabel: formatRecapMinutes(stats.totalMinutes),
  }
}

export function formatPositionBreakdownLine(stats: PlayerPositionRatingStats): string {
  const avg = formatAverageRatingLabel(stats.averageRating)
  return `Performance as ${stats.position}: avg ${avg}/5`
}

export function formatPositionBreakdownDetail(stats: PlayerPositionRatingStats): string {
  const matchLabel = stats.matchCount === 1 ? 'match' : 'matches'
  return `${stats.matchCount} ${matchLabel} · ${stats.highRatingPercent}% rated 4–5 (Avg: ${formatAverageRatingLabel(stats.averageRating)}/5)`
}
