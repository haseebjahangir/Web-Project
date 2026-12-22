import { test, expect } from '@playwright/test'

// The header once needed more room than a phone has: the page scrolled sideways and "Sign up" broke in two.
// 320 is the narrowest phone still in use, 390 a current iPhone, 640 the first width with the wider header.
const WIDTHS = [320, 360, 390, 640]

async function expectHeaderFits(page, width) {
  await page.setViewportSize({ width, height: 740 })
  const report = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('header > div a, header > div button')]
      .map((el) => ({ name: el.getAttribute('aria-label') || el.textContent.trim(), box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0)
    return {
      page: document.documentElement.scrollWidth,
      outside: boxes.filter(({ box }) => box.left < 0 || box.right > document.documentElement.clientWidth).map((b) => b.name),
      wrapped: boxes.filter(({ box }) => box.height > 48).map((b) => b.name),
      squashed: boxes.filter(({ box }) => box.width < 39).map((b) => b.name),
    }
  })
  expect(report, `header at ${width}px`).toEqual({ page: width, outside: [], wrapped: [], squashed: [] })
}

for (const lang of ['en', 'ur']) {
  test(`the header fits a phone when signed out (${lang})`, async ({ page }) => {
    await page.goto('/')
    if (lang === 'ur') await page.getByRole('button', { name: /^Language/ }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    for (const width of WIDTHS) await expectHeaderFits(page, width)
  })
}

test('a phone visitor can still sign up, from the menu', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('navigation', { name: 'Mobile' }).getByRole('link', { name: 'Sign up' }).click()
  await expect(page).toHaveURL(/\/register$/)
  await expect(page.getByRole('navigation', { name: 'Mobile' })).toBeHidden()
})

test('the header and its notifications fit a phone when signed in', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('hamza@foodloop.test')
  await page.getByLabel('Password').fill('foodloop123')
  await page.locator('form').getByRole('button', { name: 'Log in' }).click()
  await expect(page.getByRole('button', { name: /^Notifications/ })).toBeVisible()
  for (const width of WIDTHS) await expectHeaderFits(page, width)
  await page.setViewportSize({ width: 360, height: 740 })
  await page.getByRole('button', { name: /^Notifications/ }).click()
  const panel = await page.locator('header p', { hasText: 'Notifications' }).locator('..').boundingBox()
  expect(panel.x).toBeGreaterThanOrEqual(0)
  expect(panel.x + panel.width).toBeLessThanOrEqual(360)
})
