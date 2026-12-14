import { expect, test, type Page } from '@playwright/test'
import {
  skipUnlessStaffE2e,
  staffBrowserAuthPayload,
  staffE2eSkipReason,
} from './staff-session'

async function injectStaffSession(page: Page) {
  const payload = await staffBrowserAuthPayload()
  await page.addInitScript(
    ({ storageKey, sessionJson }) => {
      localStorage.setItem(storageKey, sessionJson)
      localStorage.removeItem('last_seen_version')
    },
    payload,
  )
}

test.describe('coach whats new', () => {
  test('staff session opens What’s New and clears the unread dot', async ({ page }) => {
    const reason = staffE2eSkipReason()
    if (reason) {
      skipUnlessStaffE2e(test, reason)
      return
    }

    await injectStaffSession(page)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: 'Staff Login' })).toHaveCount(0)

    const unread = page.getByRole('button', { name: /what's new, new updates available/i })
    await expect(unread).toBeVisible()
    await unread.click()

    await expect(page.getByRole('heading', { name: /what.?s new/i })).toBeVisible()
    await expect(
      page.getByRole('heading', { name: /iphone live pitch stays usable/i }),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: /bench players due to come on/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /halftime in one tap/i })).toBeVisible()
    await expect(page.getByText(/tall scoreboard no longer crushes the pitch/i)).toBeVisible()
    await expect(page.getByText(/turns amber when they need to come on soon/i)).toBeVisible()
    await expect(page.getByText(/clear the whole pitch/i)).toBeVisible()
    await expect(page.getByRole('heading', { name: /edit goals and share the pitch/i })).toHaveCount(
      0,
    )
    await expect(page.getByRole('heading', { name: /recaps and the club hub/i })).toHaveCount(0)
    await expect(page.getByRole('link', { name: /see all updates/i })).toBeVisible()
    await expect(page.getByText('Parent Hub that keeps up')).toHaveCount(0)
    await expect(page.getByText('Named formations and fair minutes')).toHaveCount(0)
    await expect(page.getByText('Confirm an early whistle')).toHaveCount(0)
    await expect(page.getByText('Own goals and Goal taps')).toHaveCount(0)

    await page.getByRole('link', { name: /see all updates/i }).click()
    await expect(page).toHaveURL(/\/changelog\/?$/)
    await expect(page.getByRole('heading', { name: /what.?s new/i })).toBeVisible()
    await expect(
      page.getByRole('heading', { name: /iphone live pitch stays usable/i }),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: /bench players due to come on/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /halftime in one tap/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /parent hub that keeps up/i })).toBeVisible()
    await expect(
      page.getByRole('heading', { name: /named formations and fair minutes/i }),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: /confirm an early whistle/i })).toBeVisible()
    await expect(
      page.getByRole('heading', { name: /scheduling and full game time/i }),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: /smoother game days/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /recaps you can trust/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /clearer sideline/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /faster live match/i })).toBeVisible()
    await expect(page.getByRole('heading', { name: /parent hub recaps/i })).toBeVisible()

    await page.getByRole('button', { name: 'Back to home' }).click()
    await expect(page.getByRole('button', { name: /^what's new$/i })).toBeVisible()
    await expect(unread).toHaveCount(0)
  })
})
