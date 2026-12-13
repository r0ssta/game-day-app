import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { playersForActiveSeason, type E2eRosterGroup } from './pick-e2e-roster'

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')

function loadEnvFiles() {
  for (const name of ['.env', '.env.local']) {
    const envPath = path.join(ROOT, name)
    if (!fs.existsSync(envPath)) continue
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const index = trimmed.indexOf('=')
      if (index <= 0) continue
      const key = trimmed.slice(0, index).trim()
      let value = trimmed.slice(index + 1).trim()
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1)
      }
      if (process.env[key] === undefined) process.env[key] = value
    }
  }
}

loadEnvFiles()

function supabaseEnv() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  const key =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY
  return { url, key }
}

export function staffE2eSkipReason(): string | null {
  const { url, key } = supabaseEnv()
  if (!url || !key) return 'Supabase URL/key not configured'
  if (process.env.E2E_STAFF_ACCESS_TOKEN?.trim()) return null
  if (process.env.E2E_STAFF_EMAIL?.trim() && process.env.E2E_STAFF_PASSWORD) return null
  return 'Set E2E_STAFF_EMAIL + E2E_STAFF_PASSWORD, or E2E_STAFF_ACCESS_TOKEN'
}

/** Locally skip; in CI a missing staff session is a failed deploy check. */
export function skipUnlessStaffE2e(
  test: { skip: (condition?: boolean, description?: string) => void },
  reason: string,
): void {
  if (process.env.CI) {
    throw new Error(`Staff e2e required in CI: ${reason}`)
  }
  test.skip(true, reason)
}

export async function staffPasswordSession() {
  const { url, key } = supabaseEnv()
  if (!url || !key) throw new Error('Supabase env not configured')
  const email = process.env.E2E_STAFF_EMAIL?.trim()
  const password = process.env.E2E_STAFF_PASSWORD
  if (!email || !password) throw new Error('Staff e2e credentials not configured')

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error || !data.session?.access_token) {
    throw new Error(error?.message || 'Staff password sign-in failed')
  }
  return data.session
}

export async function staffAccessToken(): Promise<string> {
  const preset = process.env.E2E_STAFF_ACCESS_TOKEN?.trim()
  if (preset) return preset
  const session = await staffPasswordSession()
  return session.access_token
}

export function supabaseAuthStorageKey(): string {
  const { url } = supabaseEnv()
  if (!url) throw new Error('Supabase env not configured')
  const ref = new URL(url).hostname.split('.')[0]
  return `sb-${ref}-auth-token`
}

export async function staffBrowserAuthPayload(): Promise<{ storageKey: string; sessionJson: string }> {
  const preset = process.env.E2E_STAFF_ACCESS_TOKEN?.trim()
  if (preset) {
    throw new Error('Browser session inject needs E2E_STAFF_EMAIL + E2E_STAFF_PASSWORD (full session)')
  }
  const session = await staffPasswordSession()
  return {
    storageKey: supabaseAuthStorageKey(),
    sessionJson: JSON.stringify(session),
  }
}

export function staffSupabase(accessToken: string): SupabaseClient {
  const { url, key } = supabaseEnv()
  if (!url || !key) throw new Error('Supabase env not configured')
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export type E2eTestPlayer = { id: string; label: string }

export type E2eTestMatch = {
  matchId: string
  teamId: string
  teamName: string
  teamSlug: string
  seasonId: string
  starter: E2eTestPlayer
  bench: E2eTestPlayer
}

async function resolveE2eTeam(
  supabase: SupabaseClient,
): Promise<{ id: string; name: string; slug: string; clubId: string } | { skip: string }> {
  const teamId = process.env.E2E_TEAM_ID?.trim()
  const teamSlug = process.env.E2E_TEAM_SLUG?.trim()
  if (!teamId && !teamSlug) {
    return {
      skip: 'Set E2E_TEAM_ID or E2E_TEAM_SLUG so writes do not hit the first active team',
    }
  }

  let query = supabase.from('teams').select('id, name, slug, club_id').eq('active_status', true)
  query = teamId ? query.eq('id', teamId) : query.eq('slug', teamSlug)
  const { data, error } = await query.maybeSingle()
  if (error) return { skip: `Could not load e2e team: ${error.message}` }
  if (!data?.id) {
    return {
      skip: teamId
        ? `No active team for E2E_TEAM_ID=${teamId}`
        : `No active team for E2E_TEAM_SLUG=${teamSlug}`,
    }
  }
  const clubId = typeof data.club_id === 'string' ? data.club_id : ''
  if (!clubId) return { skip: 'E2E team has no club' }
  return {
    id: data.id as string,
    name: String(data.name || 'E2E Team'),
    slug: String(data.slug || teamSlug || ''),
    clubId,
  }
}

function rosterLabel(jersey: unknown, index: number): string {
  return typeof jersey === 'number' ? `#${jersey} E2E` : `E2E ${index + 1}`
}

function seasonStatus(value: unknown): string | null {
  if (Array.isArray(value)) return seasonStatus(value[0])
  if (!value || typeof value !== 'object' || !('status' in value)) return null
  const status = (value as { status?: unknown }).status
  return typeof status === 'string' ? status : null
}

async function resolveActiveSeasonId(
  supabase: SupabaseClient,
  clubId: string,
): Promise<{ id: string } | { skip: string }> {
  const { data, error } = await supabase
    .from('seasons')
    .select('id')
    .eq('club_id', clubId)
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) return { skip: `Could not load the active season: ${error.message}` }
  const id = data?.[0]?.id
  if (typeof id !== 'string' || !id) return { skip: 'No active season for the E2E club' }
  return { id }
}

/**
 * The match has to sit on the club's active season. Players can be borrowed
 * from an older roster when that season does not list this team yet.
 */
async function resolveE2eLineup(
  supabase: SupabaseClient,
  teamId: string,
  clubId: string,
): Promise<{ seasonId: string; players: E2eTestPlayer[] } | { skip: string }> {
  const season = await resolveActiveSeasonId(supabase, clubId)
  if ('skip' in season) return season

  const { data, error } = await supabase
    .from('season_rosters')
    .select('season_id, player_id, primary_jersey_number, seasons(status)')
    .eq('team_id', teamId)
  if (error) return { skip: `Could not load season roster: ${error.message}` }

  const groups = new Map<string, E2eRosterGroup>()
  for (const row of data ?? []) {
    const seasonId = typeof row.season_id === 'string' ? row.season_id : ''
    const playerId = typeof row.player_id === 'string' ? row.player_id : ''
    if (!seasonId || !playerId) continue
    const group = groups.get(seasonId) ?? {
      seasonId,
      status: seasonStatus(row.seasons),
      players: [],
    }
    if (group.players.some((player) => player.id === playerId)) continue
    group.players.push({
      id: playerId,
      label: rosterLabel(row.primary_jersey_number, group.players.length),
    })
    groups.set(seasonId, group)
  }

  const players = playersForActiveSeason([...groups.values()], season.id)
  if (players.length < 2) {
    return {
      skip: `E2E team needs at least 2 players on a season roster (found ${players.length})`,
    }
  }
  return { seasonId: season.id, players }
}

export async function createE2eTestMatch(
  supabase: SupabaseClient,
): Promise<E2eTestMatch | { skip: string }> {
  const team = await resolveE2eTeam(supabase)
  if ('skip' in team) return team
  const lineup = await resolveE2eLineup(supabase, team.id, team.clubId)
  if ('skip' in lineup) return lineup
  const { seasonId, players } = lineup

  const payload: Record<string, unknown> = {
    team_id: team.id,
    season_id: seasonId,
    opponent: 'E2E Opponent',
    location: 'e2e',
    date: new Date().toISOString().slice(0, 10),
    is_test: true,
    status: 'live',
    half_length: 30,
    period_length: 30,
    total_periods: 2,
    current_period: 1,
    period: '1st',
    period_clock_started: false,
    clock_seconds: 1800,
    home_score: 0,
    away_score: 0,
  }

  const { data, error } = await supabase.from('matches').insert(payload).select('id').single()
  if (error || !data?.id) {
    return { skip: `Could not create test match: ${error?.message || 'no id'}` }
  }
  const matchId = data.id as string

  const stats = players.map((player, index) => ({
    match_id: matchId,
    player_id: player.id,
    total_minutes: 0,
    impact_score: 0,
    match_status: 'bench',
    match_position: index === 0 ? 'ST' : 'CM',
    total_seconds_played: 0,
    subbed_in_at: null,
    is_first_half_starter: false,
    is_second_half_starter: false,
    attending: true,
    plus_minus: 0,
  }))
  const { error: statsError } = await supabase.from('match_stats').insert(stats)
  if (statsError) {
    await deleteE2eTestMatch(supabase, matchId)
    return { skip: `Could not seed match_stats: ${statsError.message}` }
  }

  return {
    matchId,
    teamId: team.id,
    teamName: team.name,
    teamSlug: team.slug,
    seasonId,
    starter: players[0]!,
    bench: players[1]!,
  }
}

export async function deleteE2eTestMatch(supabase: SupabaseClient, matchId: string): Promise<void> {
  await supabase.from('match_reviews').delete().eq('match_id', matchId)
  await supabase.from('match_events').delete().eq('match_id', matchId)
  await supabase.from('match_stats').delete().eq('match_id', matchId)
  await supabase.from('matches').delete().eq('id', matchId)
}
