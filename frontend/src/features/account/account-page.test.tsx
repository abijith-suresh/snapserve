/// <reference types="node" />
import { File as NodeFile } from 'node:buffer'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { endSession, getAccessToken, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import {
  account,
  authResponse,
  HttpResponse,
  http,
  problem,
  proProfile,
  server,
} from '@/test/server'

const PHOTO_URL = '/api/v1/media/0d5c6a52-6a0e-4f0b-9d62-6a1f4a1b2c3d'

function signedIn(overrides: Parameters<typeof authResponse>[0] = {}) {
  startSession(authResponse(overrides))
}

/**
 * jsdom ships its own FormData and File, which the fetch these tests run on can't serialise (it
 * would send "[object File]"). Use Node's, which a browser's FormData behaves like.
 */
async function nodeFormData(): Promise<typeof FormData> {
  const empty = await new Response(new URLSearchParams()).formData()
  return empty.constructor as typeof FormData
}

beforeEach(async () => {
  vi.stubGlobal('FormData', await nodeFormData())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** A file the stubbed FormData accepts. */
function image(name = 'me.png', type = 'image/png', size = 1024) {
  return new NodeFile([new Uint8Array(size)], name, { type }) as unknown as File
}

describe('account page', () => {
  it('is reachable from the account menu and sends guests to log in', async () => {
    endSession()
    const guest = renderApp('/account')
    await waitFor(() => expect(guest.router.state.location.pathname).toBe('/login'))
  })

  it('opens from the account menu for a signed-in customer', async () => {
    signedIn()
    const { user, router } = renderApp('/')

    await user.click(await screen.findByRole('button', { name: /account menu/i }))
    await user.click(await screen.findByRole('menuitem', { name: 'Account settings' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/account'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Account settings' })).toBeVisible()
  })

  describe('details', () => {
    it('saves a new name and phone and updates the header', async () => {
      let sent: unknown
      server.use(
        http.put('*/api/v1/me', async ({ request }) => {
          sent = await request.json()
          return HttpResponse.json(
            account({ displayName: 'Asha R. Rao', phone: '+91 98765 43210' })
          )
        })
      )
      signedIn()
      const { user } = renderApp('/account')

      const name = await screen.findByLabelText('Name')
      expect(screen.getByRole('button', { name: 'Save details' })).toBeDisabled()
      await user.clear(name)
      await user.type(name, '  Asha R. Rao ')
      await user.type(screen.getByLabelText('Phone'), '+91 98765 43210')
      await user.click(screen.getByRole('button', { name: 'Save details' }))

      expect(await screen.findAllByText('Details saved')).not.toHaveLength(0)
      expect(sent).toEqual({ displayName: 'Asha R. Rao', phone: '+91 98765 43210' })
      expect(screen.getByRole('button', { name: /^Asha/ })).toBeInTheDocument()
    })

    it('lets a customer clear the phone but not a pro', async () => {
      signedIn({ phone: '+91 98765 43210' })
      const customer = renderApp('/account')
      await customer.user.clear(await screen.findByLabelText('Phone'))
      expect(screen.getByRole('button', { name: 'Save details' })).toBeEnabled()
    })

    it('asks a pro for a phone number', async () => {
      signedIn({ role: 'PROVIDER', displayName: 'Ravi Kumar' })
      server.use(http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(proProfile())))
      const { user } = renderApp('/account')

      const phone = await screen.findByLabelText('Phone')
      await user.type(phone, 'abc')
      await user.click(screen.getByRole('button', { name: 'Save details' }))
      expect(phone).toHaveAccessibleDescription('Enter a valid phone number, like +91 98765 43210')
      await user.clear(phone)
      await user.click(screen.getByRole('button', { name: 'Save details' }))
      expect(phone).toHaveAccessibleDescription('Enter a phone number')
    })

    it('rejects a phone number outside 7 to 15 digits and sends null when cleared', async () => {
      const bodies: unknown[] = []
      server.use(
        http.put('*/api/v1/me', async ({ request }) => {
          bodies.push(await request.json())
          return HttpResponse.json(account({ phone: undefined }))
        })
      )
      signedIn({ phone: '+91 98765 43210' })
      const { user } = renderApp('/account')

      const phone = await screen.findByLabelText('Phone')
      await user.clear(phone)
      await user.type(phone, '+91 98765 43210 12345')
      await user.click(screen.getByRole('button', { name: 'Save details' }))
      expect(phone).toHaveAccessibleDescription(/valid phone number/)
      await user.clear(phone)
      await user.type(phone, '123456')
      await user.click(screen.getByRole('button', { name: 'Save details' }))
      expect(phone).toHaveAccessibleDescription(/valid phone number/)

      await user.clear(phone)
      await user.click(screen.getByRole('button', { name: 'Save details' }))
      expect(await screen.findAllByText('Details saved')).not.toHaveLength(0)
      expect(bodies).toEqual([{ displayName: 'Asha Rao', phone: null }])
    })

    it('shows the email as plain text, not a field', async () => {
      signedIn()
      renderApp('/account')

      expect(await screen.findByText('asha@example.com')).toBeInTheDocument()
      expect(screen.queryByRole('textbox', { name: 'Email' })).not.toBeInTheDocument()
    })

    it('shows the API’s field errors', async () => {
      server.use(
        http.put('*/api/v1/me', () => problem(400, 'Request validation failed', { phone: 'Nope' }))
      )
      signedIn()
      const { user } = renderApp('/account')

      await user.type(await screen.findByLabelText('Phone'), '+91 98765 43210')
      await user.click(screen.getByRole('button', { name: 'Save details' }))
      await waitFor(() =>
        expect(screen.getByLabelText('Phone')).toHaveAccessibleDescription(/Nope/)
      )
    })
  })

  describe('photo', () => {
    it('shows initials until a photo is added', async () => {
      signedIn()
      renderApp('/account')

      const card = (await screen.findByRole('heading', { name: 'Photo' })).closest(
        '[data-slot="card"]'
      ) as HTMLElement
      expect(within(card).getByRole('img', { name: 'Asha Rao' })).toHaveTextContent('AR')
      expect(within(card).getByRole('button', { name: 'Add photo' })).toBeInTheDocument()
      expect(within(card).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
      // The live region exists before any error, so a later message is announced.
      expect(card.querySelector('[role="alert"]')).toBeEmptyDOMElement()
    })

    it('uploads the chosen file as multipart and shows the result', async () => {
      let received = ''
      let contentType: string | null = null
      server.use(
        http.put('*/api/v1/me/photo', async ({ request }) => {
          contentType = request.headers.get('Content-Type')
          received = await request.text()
          return HttpResponse.json(account({ photoUrl: PHOTO_URL }))
        })
      )
      signedIn()
      const { user } = renderApp('/account')

      await user.upload(
        await screen.findByLabelText('Choose a photo'),
        image('me.webp', 'image/webp')
      )

      expect(await screen.findAllByText('Photo updated')).not.toHaveLength(0)
      expect(contentType).toMatch(/^multipart\/form-data; boundary=/)
      expect(received).toContain('filename="me.webp"')
      expect(screen.getByRole('button', { name: 'Change photo' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument()
    })

    it('rejects the wrong type or size before uploading', async () => {
      let uploads = 0
      server.use(
        http.put('*/api/v1/me/photo', () => {
          uploads++
          return HttpResponse.json(account())
        })
      )
      signedIn()
      const { user } = renderApp('/account')
      const picker = await screen.findByLabelText('Choose a photo')

      // user-event would drop the file for not matching the input's accept list.
      picker.removeAttribute('accept')
      await user.upload(picker, image('notes.gif', 'image/gif'))
      const message = await screen.findByText('Choose a JPEG, PNG or WebP image')
      // Announced when it appears, and tied to the button that caused it.
      expect(message.closest('[role="alert"]')).not.toBeNull()
      expect(screen.getByRole('button', { name: 'Add photo' })).toHaveAccessibleDescription(
        'Choose a JPEG, PNG or WebP image'
      )

      await user.upload(picker, image('huge.png', 'image/png', 5 * 1024 * 1024 + 1))
      expect(await screen.findByText('The image must be 5 MB or smaller')).toBeInTheDocument()
      expect(uploads).toBe(0)
    })

    it('shows what the API says when it rejects the file', async () => {
      server.use(
        http.put('*/api/v1/me/photo', () =>
          problem(400, 'Upload a JPEG, PNG or WebP image', {
            file: 'Upload a JPEG, PNG or WebP image',
          })
        )
      )
      signedIn()
      const { user } = renderApp('/account')

      await user.upload(await screen.findByLabelText('Choose a photo'), image())

      expect(await screen.findByText('Upload a JPEG, PNG or WebP image')).toBeInTheDocument()
    })

    it('removes the photo', async () => {
      server.use(http.delete('*/api/v1/me/photo', () => HttpResponse.json(account())))
      signedIn({ photoUrl: PHOTO_URL })
      const { user } = renderApp('/account')

      await user.click(await screen.findByRole('button', { name: 'Remove' }))

      expect(await screen.findAllByText('Photo removed')).not.toHaveLength(0)
      expect(screen.getByRole('button', { name: 'Add photo' })).toBeInTheDocument()
    })

    it('appears on the pro profile page too', async () => {
      signedIn({ role: 'PROVIDER', displayName: 'Ravi Kumar' })
      renderApp('/pro/profile')

      expect(await screen.findByRole('heading', { name: 'Photo' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Add photo' })).toBeInTheDocument()
    })
  })

  describe('password', () => {
    async function fill(user: ReturnType<typeof renderApp>['user'], values: string[]) {
      await user.type(await screen.findByLabelText('Current password'), values[0] ?? '')
      await user.type(screen.getByLabelText('New password'), values[1] ?? '')
      await user.type(screen.getByLabelText('Confirm new password'), values[2] ?? '')
    }

    it('changes it and carries on with the new session', async () => {
      let sent: unknown
      server.use(
        http.post('*/api/v1/me/password', async ({ request }) => {
          sent = await request.json()
          return HttpResponse.json(authResponse({}, 'access-after-change'))
        })
      )
      signedIn()
      const { user } = renderApp('/account')

      await fill(user, ['old password 1', 'a brand new passphrase', 'a brand new passphrase'])
      await user.click(screen.getByRole('button', { name: 'Change password' }))

      expect(
        await screen.findAllByText(
          'Password changed. Other devices are logged out within 15 minutes.'
        )
      ).not.toHaveLength(0)
      expect(sent).toEqual({
        currentPassword: 'old password 1',
        newPassword: 'a brand new passphrase',
      })
      expect(getAccessToken()).toBe('access-after-change')
      expect(screen.getByLabelText('Current password')).toHaveValue('')
    })

    it('catches a short password and a mismatch before asking the API', async () => {
      let calls = 0
      server.use(
        http.post('*/api/v1/me/password', () => {
          calls++
          return HttpResponse.json(authResponse())
        })
      )
      signedIn()
      const { user } = renderApp('/account')

      await fill(user, ['old password 1', 'short', 'different'])
      await user.click(screen.getByRole('button', { name: 'Change password' }))

      expect(screen.getByLabelText('New password')).toHaveAccessibleDescription(
        /Use at least 10 characters/
      )
      expect(screen.getByLabelText('Confirm new password')).toHaveAccessibleDescription(
        'The two passwords don’t match'
      )
      expect(calls).toBe(0)
      // The "at least 10 characters" hint steps aside while the error says the same thing.
      expect(screen.getByLabelText('New password')).not.toHaveAccessibleDescription(
        /At least 10 characters\./
      )
    })

    it('puts a wrong current password on its field', async () => {
      server.use(
        http.post('*/api/v1/me/password', () =>
          problem(400, 'Request validation failed', {
            currentPassword: 'That isn’t your current password',
          })
        )
      )
      signedIn()
      const { user } = renderApp('/account')

      await fill(user, ['not it at all', 'a brand new passphrase', 'a brand new passphrase'])
      await user.click(screen.getByRole('button', { name: 'Change password' }))

      await waitFor(() =>
        expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription(
          'That isn’t your current password'
        )
      )
      expect(getAccessToken()).toBe('access-1')
    })

    it('says when it is throttled', async () => {
      server.use(
        http.post('*/api/v1/me/password', () =>
          HttpResponse.json(
            { status: 429, detail: 'Too many failed login attempts. Try again later.' },
            {
              status: 429,
              headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '600' },
            }
          )
        )
      )
      signedIn()
      const { user } = renderApp('/account')

      await fill(user, ['not it at all', 'a brand new passphrase', 'a brand new passphrase'])
      await user.click(screen.getByRole('button', { name: 'Change password' }))

      expect(await screen.findByText('Too many attempts. Try again in 10 minutes.')).toBeVisible()
    })
  })
})
