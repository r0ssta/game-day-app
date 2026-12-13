/** Shared responsive layout classes for app screens and modals. */

export const APP_TOP_OFFSET = 'pt-14'

/** Fills AppNavShell; each screen scrolls itself when needed. */
export const APP_SHELL =
  'flex h-full min-h-0 w-full flex-col overflow-y-auto overflow-x-hidden bg-background'

/** Locked viewport shell for Game Day setup / lineup (no page scroll). */
export const APP_SHELL_LOCKED =
  'flex h-full min-h-0 w-full flex-col overflow-hidden bg-background'

export const APP_CONTAINER =
  'mx-auto w-full max-w-md px-4 sm:px-6 md:max-w-2xl lg:max-w-4xl'

export const APP_CONTAINER_TIGHT =
  'mx-auto w-full max-w-md px-4 sm:px-6 md:max-w-lg lg:max-w-xl'

/** Pitch on top / bench below on mobile; side-by-side from tablet up. */
export const PITCH_BENCH_LAYOUT =
  'grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden md:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] md:items-stretch lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]'

/** Flow layout: pitch + bench grow with page scroll (no nested scrollers). */
export const PITCH_BENCH_LAYOUT_FLOW =
  'grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]'

/**
 * Live match on a phone: height-capped pitch over a bench that scrolls in the
 * leftover space. From `md` up, the same sidebar as the flow layout.
 */
export const LIVE_PITCH_BENCH_LAYOUT =
  'flex min-h-0 flex-1 flex-col gap-2 overflow-hidden md:grid md:flex-none md:grid-cols-[minmax(0,1fr)_minmax(260px,320px)] md:items-stretch md:gap-4 md:overflow-visible lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_380px]'

/** Phone pitch frame: prefer 42dvh, yield height so the bench stays on screen. */
export const LIVE_PITCH_FRAME =
  'relative min-h-0 w-full min-w-0 shrink grow-0 basis-[42dvh] overflow-visible md:static md:h-auto md:shrink-0 md:basis-auto'

/** Phone bench: fills leftover height and scrolls. Tablet+ grows with the page. */
export const LIVE_PITCH_BENCH_SIDEBAR =
  'flex min-h-[7.5rem] min-w-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain md:min-h-0 md:flex-none md:gap-4 md:overflow-visible'

/** Bench column: fills height; put overflow-y-auto on the inner player list. */
export const PITCH_BENCH_SIDEBAR =
  'flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden'

/** Bench column in page-scroll contexts — lists grow; parent page is the only scroller. */
export const PITCH_BENCH_SIDEBAR_FLOW = 'flex min-w-0 flex-col gap-4'

export const MODAL_OVERLAY =
  'fixed inset-0 z-[100] flex flex-col justify-end bg-background/80 p-0 backdrop-blur-sm md:items-center md:justify-center md:p-4'

export const MODAL_PANEL =
  'mx-auto flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border-t border-border bg-popover shadow-2xl md:max-h-[85vh] md:rounded-2xl md:border md:shadow-2xl'

export const TOUCH_ICON_BUTTON =
  'flex size-11 shrink-0 touch-manipulation items-center justify-center rounded-lg active:scale-90'

export const TOUCH_ROW = 'min-h-11 touch-manipulation'
