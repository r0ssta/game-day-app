import { normalizeVenue, venueLabel, type Venue } from '@/lib/age-groups'
import { cn } from '@/lib/utils'

export function VenueBadge({ venue }: { venue: Venue | string | null | undefined }) {
  const resolved = normalizeVenue(venue)
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest',
        resolved === 'indoor'
          ? 'border-athletic/40 bg-athletic/15 text-foreground'
          : 'border-border bg-secondary text-muted-foreground',
      )}
    >
      {venueLabel(resolved)}
    </span>
  )
}

export function VenueToggle({
  value,
  onChange,
  disabled = false,
  name = 'venue',
}: {
  value: Venue
  onChange: (venue: Venue) => void
  disabled?: boolean
  name?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Indoor or outdoor"
      className="grid grid-cols-2 gap-1 rounded-xl border-2 border-border bg-background p-1"
    >
      {(['outdoor', 'indoor'] as const).map((option) => {
        const selected = value === option
        return (
          <button
            key={option}
            type="button"
            role="radio"
            name={name}
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(option)}
            className={cn(
              'min-h-11 touch-manipulation rounded-lg px-3 text-xs font-bold uppercase tracking-wide transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
              selected
                ? 'border-2 border-neon bg-neon/15 text-foreground'
                : 'border-2 border-transparent text-muted-foreground',
            )}
          >
            {venueLabel(option)}
          </button>
        )
      })}
    </div>
  )
}
