import { execFileSync } from 'node:child_process'
import path from 'node:path'
import {
  type APIRequestContext,
  type Browser,
  test as base,
  expect,
  type Locator,
  type Page,
} from '@playwright/test'

/** README § Demo data. Ramesh is the demo pro, and every demo account has this password. */
export const DEMO = {
  password: 'snapserve-demo',
  pro: { email: 'pro@demo.snapserve.test', name: 'Ramesh Gowda' },
  admin: { email: 'admin@demo.snapserve.test' },
}

const MAILPIT_URL = process.env.E2E_MAILPIT_URL ?? 'http://localhost:8025'
const COMPOSE = (process.env.E2E_COMPOSE ?? 'docker compose').split(' ')
const REPO_ROOT = path.resolve(import.meta.dirname, '../..')

type Person = 'customer' | 'pro' | 'admin'

/**
 * One browser context per person, so their sessions never mix. The test fails if any of their
 * pages threw an error nobody caught.
 */
export const test = base.extend<Record<Person, Page>>({
  customer: async ({ browser }, use) => usePerson(browser, use),
  pro: async ({ browser }, use) => usePerson(browser, use),
  admin: async ({ browser }, use) => usePerson(browser, use),
})

async function usePerson(browser: Browser, use: (page: Page) => Promise<void>) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.stack ?? error.message))
  await use(page)
  await context.close()
  expect(errors, 'uncaught page errors').toEqual([])
}

export async function logIn(page: Page, email: string) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(DEMO.password)
  await page.getByRole('button', { name: 'Log in' }).click()
  await expect(page).not.toHaveURL(/\/login/)
}

/** Lists are paged, and a database that has been used a while may push a booking off page one. */
export async function reveal(list: Locator, item: Locator) {
  const more = list.getByRole('button', { name: /^Show more/ })
  await expect(async () => {
    if (!(await item.isVisible()) && (await more.isVisible())) await more.click()
    await expect(item).toBeVisible({ timeout: 1_000 })
  }).toPass({ timeout: 30_000 })
}

/** Waits for an email to `to` that mentions `text`, through Mailpit's API. */
export async function expectEmail(request: APIRequestContext, to: string, text: string) {
  await expect
    .poll(
      async () => {
        const response = await request.get(`${MAILPIT_URL}/api/v1/search`, {
          params: { query: `to:${to} ${text}` },
        })
        return response.ok() ? (await response.json()).messages_count : response.status()
      },
      { message: `an email to ${to} mentioning ${text}` }
    )
    .toBeGreaterThan(0)
}

/**
 * Moves one booking into the past, keeping its length. A slot starts at least two hours from now
 * and a job can only be completed once it has ended, so the journey can't get there by waiting, and
 * the app gets no backdoor for it: the test edits its own booking in the Compose database.
 * The new time is the latest half hour that has ended and overlaps none of the pro's bookings.
 */
export function moveIntoThePast(bookingId: string) {
  const sql = `
    WITH target AS (
      SELECT id, provider_id, make_interval(mins => duration_minutes) AS length
      FROM bookings WHERE id = :'booking'
    ), free AS (
      SELECT t.id, slot.start, slot.start + t.length AS finish
      FROM target t
      CROSS JOIN generate_series(1, 2000) AS n
      CROSS JOIN LATERAL (
        SELECT date_bin('30 minutes', now(), TIMESTAMPTZ '2000-01-01')
          - t.length - n * INTERVAL '30 minutes' AS start
      ) AS slot
      WHERE NOT EXISTS (
        SELECT 1 FROM bookings other
        WHERE other.provider_id = t.provider_id AND other.id <> t.id
          AND other.scheduled_start < slot.start + t.length AND other.scheduled_end > slot.start
      )
      ORDER BY n LIMIT 1
    )
    UPDATE bookings SET scheduled_start = free.start, scheduled_end = free.finish
    FROM free WHERE bookings.id = free.id
    RETURNING bookings.id;
  `
  const [command = 'docker', ...args] = COMPOSE
  const moved = execFileSync(
    command,
    [
      ...args,
      'exec',
      '-T',
      'db',
      'sh',
      '-c',
      'psql -qtA -v ON_ERROR_STOP=1 -v booking="$1" -U "$POSTGRES_USER" -d "$POSTGRES_DB"',
      'sh',
      bookingId,
    ],
    { cwd: REPO_ROOT, input: sql, encoding: 'utf8' }
  )
  expect(moved.trim(), 'the booking that was moved').toBe(bookingId)
}
