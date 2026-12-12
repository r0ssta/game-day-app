import { useEffect, useMemo, useState } from 'react'
import { BasketballCourt } from '@/components/BasketballCourt'
import { EndPeriodButton, PeriodStartButton, StickyMatchActionBar } from '@/components/match/MatchActionControls'
import {
  basketballPlayLabel,
  countTeamFouls,
  parseBasketballEventNotes,
  type BasketballPlay,
  type BasketballSide,
} from '@/lib/basketball'
import { fetchMatchEvents } from '@/lib/supabase-api'
import { formatClock } from '@/lib/match-clock'
import { useMatchClockSeconds } from '@/lib/match-clock-store'
import { formatPeriodLong, formatPeriodShort } from '@/lib/match-periods'
import { APP_CONTAINER, APP_SHELL_LOCKED } from '@/lib/layout'
import { BASKETBALL_FOUL_OUT } from '@/lib/sport'
import type { TotalPeriods } from '@/types/match'
import type { MatchPlayer } from '@/types/match'

export type BasketballPlayRequest = {
  play: BasketballPlay
  side: BasketballSide
  playerId: string | null
  assistPlayerId: string | null
  foulCountBefore: number
  isOnCourt: boolean
}

type BasketballLiveScreenProps = {
  teamName: string
  opponent: string
  homeScore: number
  awayScore: number
  currentPeriod: number
  totalPeriods: TotalPeriods
  periodClockStarted: boolean
  running: boolean
  matchId: string | null
  players: MatchPlayer[]
  onLogPlay: (play: BasketballPlayRequest) => Promise<{ deduped?: boolean } | void>
  onSwap: (benchId: string, fieldId: string, position: string) => void
  onSubIn: (benchId: string, position: string) => void
  onStartPeriod: () => void
  onEndPeriod: () => void
  onEndGame: () => void
  onHome: () => void
  onDelete?: () => void
}

const OUR_PLAYS: BasketballPlay[] = ['points_2', 'points_3', 'ft_make', 'ft_miss', 'foul']
const THEIR_PLAYS: BasketballPlay[] = ['points_2', 'points_3', 'ft_make', 'ft_miss', 'foul']

export function BasketballLiveScreen({
  teamName,
  opponent,
  homeScore,
  awayScore,
  currentPeriod,
  totalPeriods,
  periodClockStarted,
  running,
  matchId,
  players,
  onLogPlay,
  onSwap,
  onSubIn,
  onStartPeriod,
  onEndPeriod,
  onEndGame,
  onHome,
  onDelete,
}: BasketballLiveScreenProps) {
  const seconds = useMatchClockSeconds()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pending, setPending] = useState<{ play: BasketballPlay; side: BasketballSide } | null>(null)
  const [scorerId, setScorerId] = useState<string | null>(null)
  const [foulEvents, setFoulEvents] = useState<Array<{ event_type: string; event_notes: string | null; player_id: string | null }>>([])

  useEffect(() => {
    if (!matchId) return
    let cancelled = false
    void fetchMatchEvents(matchId)
      .then((events) => {
        if (cancelled) return
        setFoulEvents(
          events
            .filter((event) => event.event_type === 'foul')
            .map((event) => ({
              event_type: event.event_type,
              event_notes: event.event_notes,
              player_id: event.player_id,
            })),
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [matchId])

  const personalFouls = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const event of foulEvents) {
      const parsed = parseBasketballEventNotes(event.event_notes)
      if (parsed?.side !== 'us' || !event.player_id) continue
      counts[event.player_id] = (counts[event.player_id] ?? 0) + 1
    }
    return counts
  }, [foulEvents])

  const teamFouls = useMemo(
    () => countTeamFouls(foulEvents, currentPeriod),
    [currentPeriod, foulEvents],
  )

  const recordFoul = (side: BasketballSide, playerId: string | null) => {
    setFoulEvents((current) => [
      ...current,
      {
        event_type: 'foul',
        event_notes: `${side}|${currentPeriod}`,
        player_id: playerId,
      },
    ])
  }

  const onCourt = players.filter((player) => player.attending && player.isOnField && !player.isSentOff)
  const overtime = currentPeriod > totalPeriods
  const periodLabel = formatPeriodLong(currentPeriod, totalPeriods)

  useEffect(() => {
    setPending(null)
    setScorerId(null)
  }, [currentPeriod])

  const assistOptions = useMemo(
    () => onCourt.filter((player) => player.id !== scorerId),
    [onCourt, scorerId],
  )

  const choosePlay = (play: BasketballPlay, side: BasketballSide) => {
    if (!periodClockStarted || !running) return
    if (side === 'opponent') {
      void onLogPlay({
        play,
        side,
        playerId: null,
        assistPlayerId: null,
        foulCountBefore: 0,
        isOnCourt: false,
      }).then((result) => {
        if (!result?.deduped && play === 'foul') recordFoul('opponent', null)
      })
      return
    }
    setPending({ play, side })
    setScorerId(null)
  }

  const chooseScorer = (playerId: string) => {
    if (!pending) return
    if (pending.play === 'foul' || pending.play === 'ft_miss' || pending.play === 'ft_make') {
      const player = players.find((entry) => entry.id === playerId)
      const foulCountBefore = personalFouls[playerId] ?? 0
      void onLogPlay({
        play: pending.play,
        side: 'us',
        playerId,
        assistPlayerId: null,
        foulCountBefore,
        isOnCourt: Boolean(player?.isOnField),
      }).then((result) => {
        if (!result?.deduped && pending.play === 'foul') recordFoul('us', playerId)
      })
      setPending(null)
      return
    }
    setScorerId(playerId)
  }

  const finishBasket = (assistPlayerId: string | null) => {
    if (!pending || !scorerId) return
    const player = players.find((entry) => entry.id === scorerId)
    onLogPlay({
      play: pending.play,
      side: 'us',
      playerId: scorerId,
      assistPlayerId,
      foulCountBefore: personalFouls[scorerId] ?? 0,
      isOnCourt: Boolean(player?.isOnField),
    })
    setPending(null)
    setScorerId(null)
  }

  const selectPlayer = (playerId: string) => {
    const selected = players.find((player) => player.id === selectedId)
    const next = players.find((player) => player.id === playerId)
    if (!selected || selected.id === playerId || !next) {
      setSelectedId(playerId)
      return
    }
    const selectedOn = selected.isOnField && !selected.isSentOff
    const nextOn = next.isOnField && !next.isSentOff
    if (selectedOn && !nextOn && !next.isSentOff) {
      onSwap(next.id, selected.id, selected.matchPosition || 'Guard')
      setSelectedId(null)
      return
    }
    if (!selectedOn && nextOn && !selected.isSentOff) {
      onSwap(selected.id, next.id, next.matchPosition || 'Guard')
      setSelectedId(null)
      return
    }
    setSelectedId(playerId)
  }

  const subInSelected = () => {
    if (!selectedId) return
    const player = players.find((entry) => entry.id === selectedId)
    if (!player || player.isOnField || player.isSentOff) return
    if (onCourt.length >= 5) return
    onSubIn(player.id, 'Guard')
    setSelectedId(null)
  }

  return (
    <main className={APP_SHELL_LOCKED}>
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <button
            type="button"
            onClick={onHome}
            className="text-xs font-bold uppercase tracking-widest text-muted-foreground"
          >
            Home
          </button>
          <p className="text-xs font-bold uppercase tracking-widest text-athletic">
            {formatPeriodShort(currentPeriod, totalPeriods)}
            {running ? '' : ' · stopped'}
          </p>
          <p className="font-display text-2xl font-black tabular-nums">{formatClock(seconds)}</p>
        </div>
        <div className="mx-auto mt-2 grid max-w-3xl grid-cols-[1fr_auto_1fr] items-center gap-2 text-center">
          <div>
            <p className="truncate text-xs font-bold uppercase text-muted-foreground">{teamName || 'Us'}</p>
            <p className="font-display text-4xl font-black tabular-nums">{homeScore}</p>
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              Team fouls {teamFouls.us}
            </p>
          </div>
          <p className="text-xs font-bold text-muted-foreground">vs</p>
          <div>
            <p className="truncate text-xs font-bold uppercase text-muted-foreground">
              {opponent || 'Opponent'}
            </p>
            <p className="font-display text-4xl font-black tabular-nums">{awayScore}</p>
            <p className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground">
              Team fouls {teamFouls.opponent}
            </p>
          </div>
        </div>
      </header>

      <div className={`${APP_CONTAINER} min-h-0 flex-1 space-y-4 overflow-y-auto pb-40 pt-4`}>
        <div className="grid grid-cols-2 gap-3">
          <PlayColumn
            title="Us"
            plays={OUR_PLAYS}
            disabled={!periodClockStarted || !running}
            onPlay={(play) => choosePlay(play, 'us')}
          />
          <PlayColumn
            title="Opponent"
            plays={THEIR_PLAYS}
            disabled={!periodClockStarted || !running}
            onPlay={(play) => choosePlay(play, 'opponent')}
          />
        </div>

        <BasketballCourt
          players={players}
          selectedId={selectedId}
          foulCounts={personalFouls}
          onSelect={selectPlayer}
        />

        {selectedId && onCourt.length < 5 ? (
          <button
            type="button"
            onClick={subInSelected}
            className="min-h-12 w-full rounded-xl border-2 border-neon text-sm font-black uppercase tracking-wide"
          >
            Put selected player on the court
          </button>
        ) : (
          <p className="text-center text-xs text-muted-foreground">
            Tap a court player, then a bench player, to sub. Foul-out is at {BASKETBALL_FOUL_OUT}.
          </p>
        )}

        {onDelete ? (
          <button
            type="button"
            onClick={onDelete}
            className="min-h-11 w-full rounded-xl border-2 border-danger/70 text-xs font-bold uppercase tracking-widest text-danger"
          >
            Delete game
          </button>
        ) : null}
      </div>

      <StickyMatchActionBar>
        {!periodClockStarted ? (
          <PeriodStartButton
            label={overtime ? 'Start Overtime' : `Start ${periodLabel}`}
            onStart={onStartPeriod}
          />
        ) : (
          <EndPeriodButton
            currentPeriod={currentPeriod}
            totalPeriods={totalPeriods}
            onEndPeriod={onEndPeriod}
            onEndGame={onEndGame}
          />
        )}
      </StickyMatchActionBar>

      {pending ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 p-4 sm:items-center">
          <div className="w-full max-w-md space-y-3 rounded-2xl border-2 border-border bg-card p-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-black uppercase">
                {scorerId ? 'Assist' : basketballPlayLabel(pending.play)}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setPending(null)
                  setScorerId(null)
                }}
                className="text-xs font-bold uppercase tracking-widest text-muted-foreground"
              >
                Cancel
              </button>
            </div>
            {scorerId ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {assistOptions.map((player) => (
                    <button
                      key={player.id}
                      type="button"
                      onClick={() => finishBasket(player.id)}
                      className="min-h-11 rounded-xl border-2 border-border px-3 text-sm font-bold"
                    >
                      {player.firstName}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => finishBasket(null)}
                  className="min-h-12 w-full rounded-xl bg-neon font-black uppercase tracking-wide text-neon-foreground"
                >
                  No assist
                </button>
              </>
            ) : (
              <div className="flex flex-wrap gap-2">
                {onCourt.map((player) => (
                  <button
                    key={player.id}
                    type="button"
                    onClick={() => chooseScorer(player.id)}
                    className="min-h-12 rounded-xl border-2 border-border px-3 text-sm font-bold"
                  >
                    {player.number != null ? `${player.number} ` : ''}
                    {player.firstName}
                    {pending.play === 'foul' ? ` · ${personalFouls[player.id] ?? 0}` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </main>
  )
}

function PlayColumn({
  title,
  plays,
  disabled,
  onPlay,
}: {
  title: string
  plays: BasketballPlay[]
  disabled: boolean
  onPlay: (play: BasketballPlay) => void
}) {
  return (
    <div className="space-y-2">
      <p className="text-center text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
        {title}
      </p>
      {plays.map((play) => (
        <button
          key={play}
          type="button"
          disabled={disabled}
          onClick={() => onPlay(play)}
          className="min-h-11 w-full rounded-xl border-2 border-border bg-card text-sm font-black uppercase tracking-wide disabled:opacity-40"
        >
          {basketballPlayLabel(play)}
        </button>
      ))}
    </div>
  )
}
