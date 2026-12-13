import { useMatchClockSelector } from '@/lib/match-clock-store'
import { needsBenchEntryCue, needsSubRotationCue } from '@/lib/play-time'
import type { MatchPlayer } from '@/types/match'

/** True once an on-field stint crosses the sub cue. Stays quiet on other clock ticks. */
export function useLiveSubCue(player: MatchPlayer, halfLengthSeconds: number): boolean {
  return useMatchClockSelector((seconds) =>
    needsSubRotationCue(player, seconds, halfLengthSeconds),
  )
}

/** True when a benched player must come on soon to reach half of this period. */
export function useLiveBenchEntryCue(player: MatchPlayer, halfLengthSeconds: number): boolean {
  return useMatchClockSelector((seconds) =>
    needsBenchEntryCue(player, seconds, halfLengthSeconds),
  )
}
