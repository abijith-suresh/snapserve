import { expect } from '@playwright/test'
import { DEMO, expectEmail, logIn, moveIntoThePast, test } from './support'

test('from sign-up to a moderated review', async ({ customer, pro, admin, request }) => {
  // Unique per run, so it can run again on the same database.
  const run = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  const customerName = `E2E ${run}`
  const proName = `Asha E2E ${run}`
  const proEmail = `e2e-pro-${run}@example.com`
  const comment = `Fixed the switch quickly. Run ${run}.`
  let bookingId = ''
  let proPath = ''

  await test.step('a new pro signs up and sets up their profile', async () => {
    await pro.goto('/become-a-pro')
    await pro.getByLabel('Your name').fill(proName)
    await pro.getByLabel('Email').fill(proEmail)
    await pro.getByLabel('Password', { exact: true }).fill(DEMO.password)
    await pro.getByRole('button', { name: 'Create pro account' }).click()

    await pro.getByLabel('Headline').fill('Licensed electrician')
    await pro.getByLabel('About your work').fill('Ten years of wiring and switchboard repairs.')
    await pro.getByLabel('Phone').fill('+91 98765 43210')
    await pro.getByLabel('Years of experience').fill('10')
    await pro.getByRole('button', { name: 'Continue', exact: true }).click()
    // Checkboxes and radios are visually hidden inside their labels, so choose with the keyboard.
    const city = pro.getByRole('checkbox', { name: /Bengaluru/ })
    await city.press('Space')
    await expect(city).toBeChecked()
    await pro.getByRole('button', { name: 'Save and continue' }).click()
    // The suggested week.
    await expect(pro.getByRole('switch', { name: 'Monday' })).toBeChecked()
    await pro.getByRole('button', { name: 'Save and continue' }).click()
    const category = pro.getByRole('radio', { name: 'Electrical' })
    await category.press('Space')
    await expect(category).toBeChecked()
    await pro.getByLabel('Service title').fill('Switchboard repair')
    await pro.getByRole('textbox', { name: 'Price' }).fill('499')
    await pro.getByLabel('How long it takes').selectOption('60')
    await pro.getByRole('button', { name: 'Save and finish' }).click()

    await expect(pro).toHaveURL(/\/pro\/dashboard$/)
    await expect(pro.getByText('Your profile is under review.')).toBeVisible()
  })

  await test.step('the admin approves them', async () => {
    await logIn(admin, DEMO.admin.email)
    await admin.goto('/admin/pros')
    await admin.getByRole('button', { name: `Review ${proName}` }).click()
    const approve = admin.getByRole('button', { name: `Approve ${proName}` })
    await approve.click()
    await expect(approve).toHaveCount(0)
    await expectEmail(request, proEmail, 'approved')

    await pro.reload()
    await expect(pro.getByText('No requests or jobs right now.')).toBeVisible()
    await expect(pro.getByText('Your profile is under review.')).toHaveCount(0)
  })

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
    await search.fill(proName)
    await search.press('Enter')
    await customer.getByRole('link', { name: proName, exact: true }).click()
    await expect(customer.getByRole('heading', { level: 1, name: proName })).toBeVisible()
    proPath = new URL(customer.url()).pathname

    const available = customer.getByRole('region', { name: 'Next available' })
    await expect(available.getByRole('grid')).toBeVisible()
    await customer.getByRole('link', { name: 'Book Asha', exact: true }).click()
    await expect(customer.getByRole('heading', { name: /Service and time/ })).toBeVisible()
    // Their only service is already chosen.
    await expect(customer.getByText('Switchboard repair', { exact: true })).toBeVisible()
    // The latest free day of the month the calendar opens on.
    const day = customer
      .getByRole('grid')
      .getByRole('button', { name: /, \d+ free times?$/ })
      .last()
    await day.click()
    await expect(customer.getByRole('gridcell', { selected: true })).toHaveText(
      await day.innerText()
    )
    // The time radios are visually hidden inside their labels, so choose with the keyboard.
    const time = customer
      .getByRole('group', { name: /^Start time/ })
      .getByRole('radio')
      .first()
    await time.press('Space')
    await expect(time).toBeChecked()
    await customer.getByRole('button', { name: 'Continue' }).click()
    await customer.getByLabel('House or flat, and street').fill('12, 1st Main Road')
    await customer.getByLabel('City').selectOption('bengaluru')
    await customer.getByLabel('PIN code').fill('560038')
    await customer.getByRole('button', { name: 'Continue' }).click()
    await expect(customer.getByRole('heading', { name: /Check and send/ })).toBeVisible()
    // The review ignores a press for half a second, so a double tap can't send it unread.
    await customer.waitForTimeout(600)
    await customer.getByRole('button', { name: 'Send request' }).click()

    await expect(customer).toHaveURL(/\/bookings\/[0-9a-f-]{36}$/)
    bookingId = new URL(customer.url()).pathname.split('/').at(-1) ?? ''
  })

  await test.step('the pro is emailed about the request', async () => {
    await expectEmail(request, proEmail, bookingId)
  })

  // The only booking this new pro has.
  const row = pro.getByRole('article', { name: 'Switchboard repair' })

  await test.step('the pro sees the request and accepts', async () => {
    await pro.reload()
    const needs = pro.getByRole('region', { name: 'Needs you' })
    await needs.getByRole('button', { name: 'Accept' }).click()

    const next = pro.getByRole('region', { name: 'Next jobs' })
    await expect(next.getByRole('article').filter({ hasText: customerName })).toBeVisible()
  })

  await test.step('the customer sees it confirmed and gets the pro’s number', async () => {
    await customer.reload()
    await expect(customer.getByRole('heading', { name: 'Asha is booked' })).toBeVisible()
    await expect(customer.getByRole('link', { name: /^Call Asha/ })).toHaveAttribute(
      'href',
      'tel:+919876543210'
    )
  })

  await test.step('the job time passes and the pro completes it', async () => {
    moveIntoThePast(bookingId)
    await pro.reload()
    const needs = pro.getByRole('region', { name: 'Needs you' })
    await needs.getByRole('button', { name: 'Mark completed' }).click()
    // A completed job leaves the dashboard.
    await expect(row).toHaveCount(0)
  })

  await test.step('the customer sees it completed and leaves a review', async () => {
    await customer.goto('/bookings')
    await customer.getByRole('link', { name: 'Past', exact: true }).click()
    const past = customer.getByRole('region', { name: 'Past bookings' })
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
    await admin.goto('/admin/reviews')
    await admin.getByRole('button', { name: new RegExp(`^Hide ${customerName}`) }).click()
    await admin.getByRole('dialog').getByRole('button', { name: 'Hide review' }).click()
    await expect(
      admin.getByRole('button', { name: new RegExp(`^Unhide ${customerName}`) })
    ).toBeVisible()
  })

  await test.step('it’s gone from the public page', async () => {
    await customer.reload()
    // It was their only review. Wait for the empty state, or an unloaded page would pass.
    await expect(publicReviews.getByText('No reviews yet')).toBeVisible()
    await expect(publicReviews.getByText(comment)).toHaveCount(0)
  })
})
