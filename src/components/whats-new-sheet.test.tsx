import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { WhatsNewSheet } from '@/components/WhatsNewSheet'
import type { ChangelogRelease } from '@/data/changelog'

const releases: ChangelogRelease[] = [1, 2, 3, 4].map((n) => ({
  version: `2026.12.${n}`,
  date: 'December 13, 2026',
  title: `Release ${n}`,
  features: ['A note'],
}))

describe('WhatsNewSheet', () => {
  it('keeps See all updates in the footer so the notes can scroll', () => {
    const html = renderToStaticMarkup(
      <WhatsNewSheet open releases={releases} onClose={() => {}} />,
    )
    const scroller = html.slice(html.indexOf('overflow-y-auto'), html.lastIndexOf('border-t-2'))
    const footer = html.slice(html.lastIndexOf('border-t-2'))
    expect(scroller).not.toContain('See all updates')
    expect(footer).toContain('See all updates')
    expect(footer).toContain('Close')
  })
})
