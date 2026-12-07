import { Minus, Plus } from 'lucide-react'
import {
  clampHalfLengthMinutes,
  MAX_HALF_LENGTH_MINUTES,
  MIN_HALF_LENGTH_MINUTES,
  stepHalfLengthMinutes,
} from '@/lib/match-clock'

export function HalfLengthStepper({
  id,
  value,
  onChange,
  step,
  disabled = false,
}: {
  id: string
  value: number
  onChange: (minutes: number) => void
  step: number
  disabled?: boolean
}) {
  const canDecrement = value - step >= MIN_HALF_LENGTH_MINUTES
  const canIncrement = value + step <= MAX_HALF_LENGTH_MINUTES
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        disabled={disabled || !canDecrement}
        aria-label={`Decrease by ${step} minute${step === 1 ? '' : 's'}`}
        onClick={() => onChange(stepHalfLengthMinutes(value, -1, step))}
        className="flex size-12 shrink-0 touch-manipulation items-center justify-center rounded-xl border-2 border-border bg-secondary text-foreground active:scale-[0.98] disabled:opacity-40"
      >
        <Minus className="size-5" strokeWidth={2.5} />
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={MIN_HALF_LENGTH_MINUTES}
        max={MAX_HALF_LENGTH_MINUTES}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          const next = Number(event.target.value)
          if (!Number.isFinite(next)) return
          onChange(clampHalfLengthMinutes(next))
        }}
        className="min-h-12 w-full rounded-xl border-2 border-border bg-background px-3 text-center font-display text-3xl font-black tabular-nums text-foreground focus:border-neon focus:outline-none focus:ring-2 focus:ring-neon/30 disabled:opacity-50"
      />
      <button
        type="button"
        disabled={disabled || !canIncrement}
        aria-label={`Increase by ${step} minute${step === 1 ? '' : 's'}`}
        onClick={() => onChange(stepHalfLengthMinutes(value, 1, step))}
        className="flex size-12 shrink-0 touch-manipulation items-center justify-center rounded-xl border-2 border-border bg-secondary text-foreground active:scale-[0.98] disabled:opacity-40"
      >
        <Plus className="size-5" strokeWidth={2.5} />
      </button>
    </div>
  )
}
