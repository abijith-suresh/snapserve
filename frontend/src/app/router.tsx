import { KeyRound, Store, UserRoundPlus } from 'lucide-react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from '@/components/layout/app-shell'
import { PageLoading } from '@/components/states/states'
import { BrowsePage } from '@/pages/browse-page'
import { ComingSoonPage } from '@/pages/coming-soon-page'
import { LandingPage } from '@/pages/landing/landing-page'
import { NotFoundPage } from '@/pages/not-found-page'
import { RouteErrorPage } from '@/pages/route-error-page'

/** Development-only routes. The condition is static, so production builds drop them. */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: 'dev/style-guide',
        lazy: async () => {
          const { StyleGuidePage } = await import('@/pages/dev/style-guide-page')
          return { Component: StyleGuidePage }
        },
      },
    ]
  : []

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <PageLoading />,
    children: [
      { index: true, element: <LandingPage /> },
      { path: 'pros', element: <BrowsePage /> },
      {
        path: 'login',
        element: (
          <ComingSoonPage
            pageTitle="Log in"
            icon={KeyRound}
            title="Logging in isn’t open yet"
            description="Accounts are on their way. Until then you can look around the services pros offer."
          />
        ),
      },
      {
        path: 'signup',
        element: (
          <ComingSoonPage
            pageTitle="Sign up"
            icon={UserRoundPlus}
            title="Sign-up isn’t open yet"
            description="Soon you’ll be able to create an account to book pros, or to offer your own services. Until then you can look around."
          />
        ),
      },
      {
        path: 'become-a-pro',
        element: (
          <ComingSoonPage
            pageTitle="Become a pro"
            icon={Store}
            title="Pro sign-up isn’t open yet"
            description="Soon you’ll be able to set up a profile, list your services and prices, and choose the hours you work."
          />
        ),
      },
      ...devRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
