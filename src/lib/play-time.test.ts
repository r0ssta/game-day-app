import { describe, expect, it } from 'vitest'
import type { MatchPlayer } from '@/types/match'
import { remainingAfterHalfLengthChange } from './match-clock'
import {
  applyKickoffSlotLineup,
  applySecondHalfLineup,
  applySubIn,
  applySubOut,
  applySubstitution,
  finalizeAllOnField,
  formatPlayingTimeBadge,
  freezeFirstHalfStarters,
  getLiveSecondsPlayed,
  getRoleSecondsAsOf,
  getSecondsPlayedAsOf,
  getSecondsPlayedThisPeriod,
  needsBenchEntryCue,
  secondsAtCurrentPeriodStart,
  shiftOpenStintAnchors,
  stampAllOnField,
} from './play-time'

const FIELD = '11111111-1111-4000-8000-000000000001'
const BENCH = '22222222-2222-4000-8000-000000000002'

function player(partial: Partial<MatchPlayer> & Pick<MatchPlayer, 'id'>): MatchPlayer {
  return {
    teamId: 't',
    number: 8,
    firstName: 'Test',
    lastName: 'Player',
    position: 'CM',
    primaryPosition: 'CM',
    secondaryPosition: 'CAM',
    ageGroup: 'U13',
    isGuest: false,
    activeStatus: true,
    impact: 'neutral',
    attending: true,
    isFirstHalfStarter: false,
    isSecondHalfStarter: false,
    isOnField: false,
    matchPosition: 'CM',
    totalSecondsPlayed: 0,
    subbedInAt: null,
    plusMinus: 0,
    yellowCardCount: 0,
    isSentOff: false,
    ...partial,
  }
}

describe('play-time', () => {
  it('freezes first-half starters from whoever is actually on the pitch', () => {
    const players = [
      player({ id: FIELD, attending: true, isOnField: true }),
      player({ id: BENCH, attending: true, isOnField: false, isFirstHalfStarter: true }),
    ]
    const frozen = freezeFirstHalfStarters(players)
    expect(frozen.find((row) => row.id === FIELD)?.isFirstHalfStarter).toBe(true)
    expect(frozen.find((row) => row.id === BENCH)?.isFirstHalfStarter).toBe(false)
  })

  it('stamps on-field players at kickoff and banks stint time on a swap', () => {
    const kickedOff = stampAllOnField(
      [
        player({ id: FIELD, isOnField: true }),
        player({ id: BENCH, isOnField: false }),
      ],
      1800,
    )
    expect(kickedOff.find((row) => row.id === FIELD)?.subbedInAt).toBe(1800)

    const after = applySubstitution(kickedOff, BENCH, FIELD, 1500)
    const off = after.find((row) => row.id === FIELD)
    const on = after.find((row) => row.id === BENCH)
    expect(off?.isOnField).toBe(false)
    expect(off?.totalSecondsPlayed).toBe(300)
    expect(off?.subbedInAt).toBeNull()
    expect(on?.isOnField).toBe(true)
    expect(on?.subbedInAt).toBe(1500)
    expect(getLiveSecondsPlayed(on!, 1200)).toBe(300)
  })

  it('uses the current pitch slots as the kickoff XI', () => {
    const linedUp = applyKickoffSlotLineup(
      [
        player({ id: FIELD, isOnField: false, matchPosition: 'CM' }),
        player({ id: BENCH, isOnField: true, matchPosition: 'ST', isFirstHalfStarter: true }),
      ],
      { gk: FIELD },
      '2-3-1',
      undefined,
      '7v7',
    )
    expect(linedUp.find((row) => row.id === FIELD)).toMatchObject({
      isOnField: true,
      matchPosition: 'GK',
    })
    expect(linedUp.find((row) => row.id === BENCH)?.isOnField).toBe(false)
  })

  it('formats playing time as whole minutes', () => {
    expect(formatPlayingTimeBadge(0)).toBe('0m')
    expect(formatPlayingTimeBadge(59)).toBe('0m')
    expect(formatPlayingTimeBadge(180)).toBe('3m')
  })

  it('includes an open on-field stint up to the whistle, not a later clock', () => {
    const starter = player({
      id: FIELD,
      isOnField: true,
      isFirstHalfStarter: true,
      subbedInAt: 1800,
      totalSecondsPlayed: 0,
    })
    const bench = player({
      id: BENCH,
      isOnField: false,
      totalSecondsPlayed: 600,
      subbedInAt: null,
    })

    expect(getSecondsPlayedAsOf(starter, 0, 1800)).toBe(1800)
    expect(getSecondsPlayedAsOf(bench, 0, 1800)).toBe(600)
    // Intermission clock must stay frozen — a reset 2nd-half countdown would zero the stint.
    expect(getSecondsPlayedAsOf(starter, 1800, 1800)).toBe(0)
  })

  it('banks open stints at the whistle even when isOnField has drifted', () => {
    const drifted = player({
      id: FIELD,
      isOnField: false,
      subbedInAt: 1800,
      totalSecondsPlayed: 0,
    })
    const [banked] = finalizeAllOnField([drifted], 0, { periodStartRemaining: 1800 })
    expect(banked.totalSecondsPlayed).toBe(1800)
    expect(banked.subbedInAt).toBeNull()
  })

  it('banks never-stamped starters from kickoff when they are still on the pitch', () => {
    const starter = player({
      id: FIELD,
      isOnField: true,
      subbedInAt: null,
      totalSecondsPlayed: 0,
    })
    const [banked] = finalizeAllOnField([starter], 120, {
      periodStartRemaining: 1800,
      onFieldIds: [FIELD],
    })
    expect(banked.totalSecondsPlayed).toBe(1680)
    expect(banked.subbedInAt).toBeNull()
  })

  it('shows later-period minutes for an unstamped on-field player who already has banked time', () => {
    const periodLength = 18 * 60
    const playedFirstPeriod = player({
      id: FIELD,
      isOnField: true,
      subbedInAt: null,
      totalSecondsPlayed: periodLength,
      fieldSecondsPlayed: periodLength,
      gkSecondsPlayed: 0,
    })

    expect(getSecondsPlayedAsOf(playedFirstPeriod, 540, periodLength)).toBe(periodLength + 540)
    expect(getRoleSecondsAsOf(playedFirstPeriod, 540, periodLength).totalSeconds).toBe(
      periodLength + 540,
    )

    const [banked] = finalizeAllOnField([playedFirstPeriod], 540, {
      periodStartRemaining: periodLength,
    })
    expect(banked.totalSecondsPlayed).toBe(periodLength)
  })

  it('does not double-count after a stint is already banked', () => {
    const alreadyBanked = player({
      id: FIELD,
      isOnField: true,
      subbedInAt: null,
      totalSecondsPlayed: 1800,
    })
    const [again] = finalizeAllOnField([alreadyBanked], 0, { periodStartRemaining: 1800 })
    expect(again.totalSecondsPlayed).toBe(1800)
  })

  it('preserves first-half totals when applying the next-period lineup', () => {
    const field = player({
      id: FIELD,
      attending: true,
      isOnField: true,
      subbedInAt: 1800,
      totalSecondsPlayed: 0,
    })
    const bench = player({
      id: BENCH,
      attending: true,
      isOnField: false,
      subbedInAt: null,
      totalSecondsPlayed: 720,
    })

    const linedUp = applySecondHalfLineup([field, bench], new Set([BENCH]), 0)
    const off = linedUp.find((row) => row.id === FIELD)
    const on = linedUp.find((row) => row.id === BENCH)

    expect(off?.totalSecondsPlayed).toBe(1800)
    expect(off?.isOnField).toBe(false)
    expect(off?.subbedInAt).toBeNull()
    expect(on?.totalSecondsPlayed).toBe(720)
    expect(on?.isOnField).toBe(true)
    expect(on?.subbedInAt).toBeNull()

    const stamped = stampAllOnField(linedUp, 1800)
    expect(stamped.find((row) => row.id === FIELD)?.totalSecondsPlayed).toBe(1800)
    expect(stamped.find((row) => row.id === BENCH)?.totalSecondsPlayed).toBe(720)
    expect(stamped.find((row) => row.id === BENCH)?.subbedInAt).toBe(1800)
  })

  it('banks GK and field minutes separately when a keeper moves outfield', () => {
    const keeper = player({
      id: FIELD,
      isOnField: true,
      matchPosition: 'GK',
      subbedInAt: 1800,
      totalSecondsPlayed: 0,
    })
    const afterGk = applySubOut([keeper], FIELD, 900)[0]
    expect(afterGk?.gkSecondsPlayed).toBe(900)
    expect(afterGk?.fieldSecondsPlayed).toBe(0)

    const backOn = applySubIn([afterGk!], FIELD, 900).map((row) =>
      row.id === FIELD ? { ...row, matchPosition: 'ST' } : row,
    )
    const afterField = applySubOut(backOn, FIELD, 300)[0]
    expect(afterField?.gkSecondsPlayed).toBe(900)
    expect(afterField?.fieldSecondsPlayed).toBe(600)
    expect(afterField?.totalSecondsPlayed).toBe(1500)

    const live = getRoleSecondsAsOf(
      player({
        id: FIELD,
        isOnField: true,
        matchPosition: 'GK',
        subbedInAt: 1800,
        totalSecondsPlayed: 0,
        fieldSecondsPlayed: 0,
        gkSecondsPlayed: 0,
      }),
      1200,
      1800,
    )
    expect(live).toEqual({ fieldSeconds: 0, gkSeconds: 600, totalSeconds: 600 })
  })

  it('keeps on-field minutes when the half length changes', () => {
    const beforeRemaining = 20 * 60
    const afterRemaining = remainingAfterHalfLengthChange(beforeRemaining, 30, 35)
    const onField = player({
      id: FIELD,
      isOnField: true,
      subbedInAt: 30 * 60,
      totalSecondsPlayed: 120,
    })
    const alreadyOff = player({
      id: BENCH,
      isOnField: false,
      subbedInAt: null,
      totalSecondsPlayed: 400,
    })
    const playedBefore = getLiveSecondsPlayed(onField, beforeRemaining)

    const shifted = shiftOpenStintAnchors(
      [onField, alreadyOff],
      afterRemaining - beforeRemaining,
    )
    const stillOn = shifted.find((row) => row.id === FIELD)

    expect(playedBefore).toBe(120 + 10 * 60)
    expect(getLiveSecondsPlayed(stillOn!, afterRemaining)).toBe(playedBefore)
    expect(stillOn?.subbedInAt).toBe(35 * 60)
    expect(shifted.find((row) => row.id === BENCH)).toBe(alreadyOff)
    expect(shiftOpenStintAnchors([onField], 0)).toEqual([onField])
  })

  it('freezes banked minutes as the start of the period at kickoff', () => {
    const kickedOff = stampAllOnField(
      [
        player({ id: FIELD, isOnField: true, totalSecondsPlayed: 1800 }),
        player({ id: BENCH, isOnField: false, totalSecondsPlayed: 600 }),
      ],
      1800,
    )
    expect(kickedOff.find((row) => row.id === FIELD)?.secondsAtPeriodStart).toBe(1800)
    expect(kickedOff.find((row) => row.id === BENCH)?.secondsAtPeriodStart).toBe(600)
  })
})

describe('bench entry cue', () => {
  const half = 30 * 60

  function benched(partial: Partial<MatchPlayer> = {}) {
    return player({
      id: BENCH,
      isOnField: false,
      subbedInAt: null,
      secondsAtPeriodStart: 0,
      totalSecondsPlayed: 0,
      ...partial,
    })
  }

  it('stays quiet at kickoff and after the player already has half the period', () => {
    expect(needsBenchEntryCue(benched(), half, half)).toBe(false)
    expect(
      needsBenchEntryCue(benched({ totalSecondsPlayed: 15 * 60 }), 10 * 60, half),
    ).toBe(false)
    expect(needsBenchEntryCue(benched({ isOnField: true, subbedInAt: half }), 10 * 60, half)).toBe(
      false,
    )
    expect(needsBenchEntryCue(benched({ isSentOff: true }), 10 * 60, half)).toBe(false)
    expect(needsBenchEntryCue(benched({ secondsAtPeriodStart: undefined }), 10 * 60, half)).toBe(
      false,
    )
  })

  it('turns on once they must enter soon to still reach half the period', () => {
    // 30-minute period, no minutes yet: warn once 7.5 minutes have elapsed.
    expect(needsBenchEntryCue(benched(), 22.5 * 60, half)).toBe(true)
    expect(needsBenchEntryCue(benched(), 22.5 * 60 + 1, half)).toBe(false)

    // Already played 5 minutes. They can wait until 10:00 remains, and the cue leads that.
    const rested = benched({ totalSecondsPlayed: 5 * 60 })
    expect(getSecondsPlayedThisPeriod(rested, 20 * 60)).toBe(5 * 60)
    expect(needsBenchEntryCue(rested, 20 * 60, half)).toBe(false)
    expect(needsBenchEntryCue(rested, 12 * 60, half)).toBe(true)
    // Past the deadline they still need to come on.
    expect(needsBenchEntryCue(rested, 4 * 60, half)).toBe(true)
  })

  it('ignores minutes from the previous period', () => {
    const rested = benched({
      totalSecondsPlayed: 20 * 60,
      secondsAtPeriodStart: 20 * 60,
    })
    expect(getSecondsPlayedThisPeriod(rested, 12 * 60)).toBe(0)
    expect(needsBenchEntryCue(rested, 12 * 60, half)).toBe(true)
    expect(needsBenchEntryCue(rested, half, half)).toBe(false)
  })

  it('rebuilds the period baseline from this period’s closed stints', () => {
    const events = [
      {
        player_id: FIELD,
        event_type: 'sub_in',
        event_notes: 'starting_lineup|ST',
        timestamp: 0,
        created_at: '2026-12-13T15:00:00.000Z',
      },
      {
        player_id: FIELD,
        event_type: 'sub_out',
        event_notes: 'period_end',
        timestamp: 1800,
        created_at: '2026-12-13T15:30:00.000Z',
      },
      {
        player_id: BENCH,
        event_type: 'sub_in',
        event_notes: 'starting_lineup|CM',
        timestamp: 0,
        created_at: '2026-12-13T15:45:00.000Z',
      },
      {
        player_id: BENCH,
        event_type: 'sub_out',
        event_notes: null,
        timestamp: 400,
        created_at: '2026-12-13T15:52:00.000Z',
      },
    ]
    expect(
      secondsAtCurrentPeriodStart(
        { id: FIELD, totalSecondsPlayed: 1800 },
        events,
      ),
    ).toBe(1800)
    expect(
      secondsAtCurrentPeriodStart(
        { id: BENCH, totalSecondsPlayed: 2200 },
        events,
      ),
    ).toBe(1800)
  })
})
