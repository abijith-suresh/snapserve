import { expect } from '@playwright/test'
import { DEMO, expectEmail, logIn, moveIntoThePast, reveal, test } from './support'

test('from sign-up to a moderated review', async ({ customer, pro, admin, request }) => {
  // Unique per run, so it can run again on the same database.
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  const customerName = `E2E ${run}`
  const comment = `Fixed the switch quickly. Run ${run}.`
  let bookingId = ''
  let proPath = ''

  await test.step('a new customer signs up', async () => {
    await customer.goto('/signup')
    await customer.getByLabel('Your name').fill(customerName)
    await customer.getByLabel('Email').fill(`e2e-${run}@example.com`)
    await customer.getByLabel('Password', { exact: true }).fill(DEMO.password)
    await customer.getByRole('button', { name: 'Create account' }).click()
    await expect(customer).toHaveURL(/\/bookings$/)
  })

  await test.step('finds a pro and books a slot', async () => {
    await customer.goto('/pros')
    const search = customer.getByRole('searchbox', { name: 'Search by name or job' })
    await search.fill(DEMO.pro.name)
    await search.press('Enter')
    await customer.getByRole('link', { name: DEMO.pro.name, exact: true }).click()
    await expect(customer.getByRole('heading', { level: 1, name: DEMO.pro.name })).toBeVisible()
    proPath = new URL(customer.url()).pathname

    await customer.getByRole('link', { name: 'Book Ramesh', exact: true }).click()
    await customer.getByRole('radio', { name: /Switchboard repair/ }).check()
    // The time radios are visually hidden inside their labels, so choose with the keyboard.
    const time = customer
      .getByRole('group', { name: /^Start time/ })
      .getByRole('radio')
      .first()
    await time.press('Space')
    await expect(time).toBeChecked()
    await customer.getByLabel('House or flat, and street').fill('12, 1st Main Road')
    await customer.getByLabel('City').selectOption('bengaluru')
    await customer.getByLabel('PIN code').fill('560038')
    await customer.getByRole('button', { name: 'Send request' }).click()

    await expect(customer).toHaveURL(/\/bookings\/[0-9a-f-]{36}$/)
    bookingId = new URL(customer.url()).pathname.split('/').at(-1) ?? ''
  })

  await test.step('the pro is emailed about the request', async () => {
    await expectEmail(request, DEMO.pro.email, bookingId)
  })

  const card = pro.getByRole('article').filter({ hasText: customerName })

  await test.step('the pro logs in, sees the request and accepts', async () => {
    await logIn(pro, DEMO.pro.email)
    const requests = pro.getByRole('region', { name: /^New requests/ })
    await reveal(requests, requests.getByRole('article').filter({ hasText: customerName }))
    await card.getByRole('button', { name: 'Accept' }).click()

    const upcoming = pro.getByRole('region', { name: /^Upcoming jobs/ })
    await reveal(upcoming, upcoming.getByRole('article').filter({ hasText: customerName }))
  })

  await test.step('the job time passes and the pro completes it', async () => {
    moveIntoThePast(bookingId)
    await pro.reload()
    const toWrapUp = pro.getByRole('region', { name: /^To wrap up/ })
    await reveal(toWrapUp, toWrapUp.getByRole('article').filter({ hasText: customerName }))
    await card.getByRole('button', { name: 'Mark completed' }).click()
    // A completed job leaves the dashboard.
    await expect(card).toHaveCount(0)
  })

  await test.step('the customer sees it completed and leaves a review', async () => {
    await customer.goto('/bookings')
    const past = customer.getByRole('region', { name: /^Past/ })
    await past.getByRole('link', { name: /Switchboard repair/ }).click()
    await expect(customer).toHaveURL(new RegExp(`/bookings/${bookingId}$`))

    const form = customer.getByRole('region', { name: /^How did/ })
    const fiveStars = form.getByRole('radio', { name: /^5 stars/ })
    await fiveStars.press('Space')
    await expect(fiveStars).toBeChecked()
    await form.getByRole('textbox').fill(comment)
    await form.getByRole('button', { name: 'Post review' }).click()
    await expect(customer.getByRole('region', { name: 'Your review' })).toContainText(comment)
  })

  const publicReviews = customer.getByRole('region', { name: 'Reviews', exact: true })

  await test.step('the review shows on the pro’s public page', async () => {
    await customer.goto(proPath)
    await expect(publicReviews.getByText(comment)).toBeVisible()
  })

  await test.step('the admin hides it', async () => {
    await logIn(admin, DEMO.admin.email)
    await admin.goto('/admin/reviews')
    await admin.getByRole('button', { name: new RegExp(`^Hide ${customerName}`) }).click()
    await admin.getByRole('dialog').getByRole('button', { name: 'Hide review' }).click()
    await expect(
      admin.getByRole('button', { name: new RegExp(`^Unhide ${customerName}`) })
    ).toBeVisible()
  })

  await test.step('it’s gone from the public page', async () => {
    await customer.reload()
    // Wait for the list itself (the pro has other reviews), or an empty page would pass.
    await expect(publicReviews.getByRole('article').first()).toBeVisible()
    await expect(publicReviews.getByText(comment)).toHaveCount(0)
  })
})
