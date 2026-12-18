// End-to-end walkthroughs of FoodLoop in a real browser, on the seeded demo data.
// Each test starts from a fresh demo (POST /demo/reset). Local test accounts only.
import { test, expect } from '@playwright/test';

const PASSWORD = 'foodloop123'; // the seed's demo password (apps/api/prisma/seed.js)
const PROVIDER_EMAIL = { 'Karachi Grill': 'karachigrill', 'Crust & Crumb Bakery': 'crust', 'FreshMart Supermarket': 'freshmart' };

test.beforeEach(async ({ request }) => {
  const res = await request.post('/api/v1/demo/reset');
  expect(res.ok()).toBeTruthy();
});

async function logIn(page, who) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(`${who}@foodloop.test`);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

test('the home page loads with tonight\'s numbers and the ticker', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.getByText(/listings open now/i).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Leaderboard' })).toBeVisible();
});

test('browse filters by category', async ({ page }) => {
  const { items } = await (await page.request.get('/api/v1/listings')).json();
  const bakery = items.find((l) => l.category === 'Bakery');
  const other = items.find((l) => l.category !== 'Bakery');
  expect(bakery && other, 'demo data has bakery and other food').toBeTruthy();
  await page.goto('/browse');
  const main = page.locator('main') // the ticker above also names listings
  await expect(main.getByText(other.title).first()).toBeVisible();
  await page.locator('#f-cat').selectOption('Bakery');
  await expect(main.getByText(other.title)).toHaveCount(0);
  await expect(main.getByText(bakery.title).first()).toBeVisible();
});

test('reserve, confirm, the provider checks the code, then "I received it"', async ({ page, browser }) => {
  const res = await page.request.get('/api/v1/listings?mode=RESCUE_DEAL');
  const { items } = await res.json();
  const listing = items.find((l) => l.quantityAvailable > 0 && PROVIDER_EMAIL[l.provider.name]);
  expect(listing, 'a rescue deal with food left').toBeTruthy();

  await logIn(page, 'hamza');
  await page.goto(`/listings/${listing.id}`);
  await page.getByRole('button', { name: /^Reserve / }).click();
  await expect(page.getByText(/held for you/)).toBeVisible();
  await page.getByRole('link', { name: 'Go to my reservations' }).click();
  await page.getByRole('button', { name: 'Confirm pickup' }).first().click();
  const code = (await page.locator('.ticket p.tabular').first().innerText()).trim();
  expect(code).toMatch(/^\d{6}$/);

  const providerContext = await browser.newContext();
  const provider = await providerContext.newPage();
  await logIn(provider, PROVIDER_EMAIL[listing.provider.name]);
  await provider.goto(`/provider/listings/${listing.id}`);
  await provider.getByPlaceholder('6-digit code').first().fill(code);
  await provider.getByRole('button', { name: 'Check code' }).first().click();
  await expect(provider.getByText('Code accepted. Hand over the food.')).toBeVisible();
  await providerContext.close();

  await page.reload();
  await page.getByRole('button', { name: 'I received it' }).first().click();
  await expect(page.getByText(/Marked as received/)).toBeVisible();
});

test('Live Night started on one page plays on another', async ({ page, browser }) => {
  await page.goto('/map');
  const other = await (await browser.newContext()).newPage();
  await other.goto('/present');
  await expect(other.getByRole('button', { name: /Play Live Night/ })).toBeVisible();
  await other.keyboard.press('p');
  await expect(page.getByText(/Live Night · [1-9]\d* of \d+/)).toBeVisible({ timeout: 20_000 });
  await other.keyboard.press('p');
  await other.context().close();
});

test('the theme toggle switches to dark mode and remembers it', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: /Change theme/ });
  for (let i = 0; i < 3 && !(await page.evaluate(() => document.documentElement.classList.contains('dark'))); i++) await toggle.click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
});
