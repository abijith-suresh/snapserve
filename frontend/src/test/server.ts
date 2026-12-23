import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import type { components } from '@/shared/api/generated/schema'

type Account = components['schemas']['Account']
type AuthResponse = components['schemas']['AuthResponse']
type ApiProblem = components['schemas']['ApiProblem']
type Category = components['schemas']['Category']
type City = components['schemas']['City']
type ProviderProfile = components['schemas']['ProviderProfile']
type Offering = components['schemas']['Offering']
type WorkingHours = components['schemas']['WorkingHours']
type ProviderCard = components['schemas']['ProviderCard']
type PublicProvider = components['schemas']['PublicProvider']
type Page<T> = { items: T[]; page: number; size: number; totalItems: number; totalPages: number }

export const CATEGORIES: Category[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    slug: 'plumbing',
    name: 'Plumbing',
    description: 'Leaks, taps, drains, fittings',
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    slug: 'electrical',
    name: 'Electrical',
    description: 'Wiring, switches, lights, fans',
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    slug: 'cleaning',
    name: 'Cleaning',
    description: 'Deep cleans, kitchens, bathrooms',
  },
]

export const CITIES: City[] = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    slug: 'bengaluru',
    name: 'Bengaluru',
    state: 'Karnataka',
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    slug: 'chennai',
    name: 'Chennai',
    state: 'Tamil Nadu',
  },
  { id: '20000000-0000-4000-8000-000000000005', slug: 'kochi', name: 'Kochi', state: 'Kerala' },
]

/** Stubs the API at the HTTP boundary. Tests add handlers with `server.use(...)`. */
export const server = setupServer(
  // By default nobody is signed in: the silent refresh on load finds no cookie.
  http.post('*/api/v1/auth/refresh', () => problem(401, 'Your session has ended. Log in again.')),
  http.get('*/api/v1/categories', () => HttpResponse.json(CATEGORIES)),
  http.get('*/api/v1/cities', () => HttpResponse.json(CITIES)),
  // No news, unless a test says otherwise; the header's bell asks on every signed-in page.
  http.get('*/api/v1/notifications/unread-count', () => HttpResponse.json({ unread: 0 })),
  http.get('*/api/v1/notifications', () => HttpResponse.json(page([]))),
  // A pro who finished onboarding, with one service.
  http.get('*/api/v1/providers/me/profile', () => HttpResponse.json(proProfile())),
  http.get('*/api/v1/providers/me/offerings', () => HttpResponse.json([offering()])),
  http.get('*/api/v1/providers/me/reviews', () => HttpResponse.json(page([]))),
  http.get('*/api/v1/providers/me/working-hours', () => HttpResponse.json(workingHours())),
  http.put('*/api/v1/providers/me/working-hours', async ({ request }) => {
    const body = (await request.json()) as { intervals: WorkingHours['intervals'] }
    return HttpResponse.json(workingHours({ intervals: body.intervals }))
  })
)

export function proProfile(overrides: Partial<ProviderProfile> = {}): ProviderProfile {
  return {
    id: '7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0002',
    displayName: 'Ravi Kumar',
    headline: 'Licensed plumber for leaks and fittings',
    bio: 'Ten years of fixing leaks.',
    phone: '+91 98765 43210',
    yearsExperience: 10,
    cities: [CITIES[0] as City],
    onboarding: { profileComplete: true, hasActiveOffering: true, complete: true },
    approval: 'APPROVED',
    publiclyVisible: true,
    ...overrides,
  }
}

/** A pro who has just signed up. */
export function newProProfile(): ProviderProfile {
  return proProfile({
    headline: undefined,
    bio: undefined,
    phone: undefined,
    yearsExperience: undefined,
    cities: [],
    onboarding: { profileComplete: false, hasActiveOffering: false, complete: false },
    approval: undefined,
    publiclyVisible: false,
  })
}

/** Monday to Saturday, nine to six, in the deployment's zone. */
export function workingHours(overrides: Partial<WorkingHours> = {}): WorkingHours {
  return {
    timeZone: 'Asia/Kolkata',
    intervals: [1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, start: '09:00', end: '18:00' })),
    bookable: true,
    ...overrides,
  }
}

export function offering(overrides: Partial<Offering> = {}): Offering {
  return {
    id: '30000000-0000-4000-8000-000000000001',
    category: CATEGORIES[0] as Category,
    title: 'Fix a leaking tap',
    description: 'Parts extra.',
    pricingType: 'FIXED',
    price: 499,
    currency: 'INR',
    durationMinutes: 60,
    active: true,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

/** A listed pro as a search result. */
export function proCard(overrides: Partial<ProviderCard> = {}): ProviderCard {
  return {
    id: '7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0002',
    displayName: 'Ravi Kumar',
    headline: 'Licensed plumber for leaks and fittings',
    yearsExperience: 10,
    cities: [CITIES[2] as City],
    categories: [CATEGORIES[0] as Category],
    startingPrice: { amount: 499, currency: 'INR', pricingType: 'FIXED', durationMinutes: 60 },
    rating: { average: 4.75, count: 12 },
    bookable: true,
    ...overrides,
  }
}

/** One page of results in the API's envelope. */
export function page<T>(items: T[], overrides: Partial<Page<T>> = {}): Page<T> {
  return {
    items,
    page: 0,
    size: 12,
    totalItems: items.length,
    totalPages: items.length === 0 ? 0 : 1,
    ...overrides,
  }
}

/** A listed pro's public page. */
export function publicProvider(overrides: Partial<PublicProvider> = {}): PublicProvider {
  return {
    id: '7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0002',
    displayName: 'Ravi Kumar',
    headline: 'Licensed plumber for leaks and fittings',
    bio: 'Ten years of fixing leaks.',
    yearsExperience: 10,
    memberSince: '2026-03-01T10:00:00Z',
    cities: [CITIES[2] as City],
    offerings: [
      {
        id: '30000000-0000-4000-8000-000000000001',
        category: CATEGORIES[0] as Category,
        title: 'Fix a leaking tap',
        description: 'Parts extra.',
        pricingType: 'FIXED',
        price: 499,
        currency: 'INR',
        durationMinutes: 60,
      },
      {
        id: '30000000-0000-4000-8000-000000000002',
        category: CATEGORIES[2] as Category,
        title: 'Deep clean a kitchen',
        pricingType: 'HOURLY',
        price: 350,
        currency: 'INR',
        minimumDurationMinutes: 120,
      },
    ],
    rating: {
      average: 4.5,
      count: 2,
      distribution: [
        { stars: 5, count: 1 },
        { stars: 4, count: 1 },
        { stars: 3, count: 0 },
        { stars: 2, count: 0 },
        { stars: 1, count: 0 },
      ],
    },
    bookable: true,
    timeZone: 'Asia/Kolkata',
    ...overrides,
  }
}

export function account(overrides: Partial<Account> = {}): Account {
  return {
    id: '7f1c0c3e-2f5e-4a8c-9a59-2a8a6f1d0001',
    email: 'asha@example.com',
    displayName: 'Asha Rao',
    role: 'CUSTOMER',
    createdAt: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

export function authResponse(
  overrides: Partial<Account> = {},
  accessToken = 'access-1'
): AuthResponse {
  return { accessToken, tokenType: 'Bearer', expiresIn: 900, account: account(overrides) }
}

export function problem(
  status: number,
  detail: string,
  fieldErrors?: Record<string, string>
): HttpResponse<ApiProblem> {
  return HttpResponse.json(
    { type: 'about:blank', title: 'Error', status, detail, instance: '/api', fieldErrors },
    { status, headers: { 'Content-Type': 'application/problem+json' } }
  )
}

export { HttpResponse, http }
