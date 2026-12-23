import { screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { endSession, startSession } from '@/shared/api/session'
import { renderApp } from '@/test/render'
import { authResponse } from '@/test/server'

const footerLinks = async () => {
  const footer = await screen.findByRole('navigation', { name: 'SnapServe' })
  return within(footer)
    .getAllByRole('link')
    .map((link) => [link.textContent, link.getAttribute('href')])
}

describe('the footer', () => {
  it('shows a visitor how to find a pro, become one and log in', async () => {
    endSession()
    renderApp('/pros')
    expect(await footerLinks()).toEqual([
      ['Find a pro', '/pros'],
      ['Become a pro', '/become-a-pro'],
      ['Log in', '/login'],
    ])
  })

  it('offers someone signed in only the search', async () => {
    startSession(authResponse({ role: 'CUSTOMER' }))
    renderApp('/pros')
    expect(await footerLinks()).toEqual([['Find a pro', '/pros']])
  })
})
