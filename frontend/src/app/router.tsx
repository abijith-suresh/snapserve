import { BadgeCheck, CalendarDays, MessageSquareWarning, UserRoundPen } from 'lucide-react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from '@/components/layout/app-shell'
import { PageLoading } from '@/components/states/states'
import { GuestOnly, RequireRole } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/login-page'
import { SignupPage } from '@/features/auth/signup-page'
import { BrowsePage } from '@/pages/browse-page'
import { ComingSoonPage } from '@/pages/coming-soon-page'
import { AdminOverviewPage } from '@/pages/homes/admin-overview-page'
import { CustomerBookingsPage } from '@/pages/homes/customer-bookings-page'
import { ProDashboardPage } from '@/pages/homes/pro-dashboard-page'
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

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <PageLoading />,
    children: [
      { index: true, element: <LandingPage /> },
      { path: 'pros', element: <BrowsePage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'signup', element: <SignupPage /> },
          { path: 'become-a-pro', element: <SignupPage defaultRole="PROVIDER" /> },
        ],
      },
      {
        element: <RequireRole roles={['CUSTOMER']} />,
        children: [{ path: 'bookings', element: <CustomerBookingsPage /> }],
      },
      {
        element: <RequireRole roles={['PROVIDER']} />,
        children: [
          { path: 'pro/dashboard', element: <ProDashboardPage /> },
          {
            path: 'pro/bookings',
            element: (
              <ComingSoonPage
                pageTitle="Bookings"
                icon={CalendarDays}
                title="Your bookings will live here"
                description="Requests to accept or decline, upcoming jobs and past work, once booking opens."
              />
            ),
          },
          {
            path: 'pro/profile',
            element: (
              <ComingSoonPage
                pageTitle="My profile"
                icon={UserRoundPen}
                title="Profile set-up is almost ready"
                description="Soon you’ll add a photo, the cities you serve, your services and your working hours here."
              />
            ),
          },
        ],
      },
      {
        element: <RequireRole roles={['ADMIN']} />,
        children: [
          { path: 'admin', element: <AdminOverviewPage /> },
          {
            path: 'admin/pros',
            element: (
              <ComingSoonPage
                pageTitle="Pros"
                icon={BadgeCheck}
                title="The verification queue is on the way"
                description="Pros waiting for the Verified badge will be listed here."
              />
            ),
          },
          {
            path: 'admin/reviews',
            element: (
              <ComingSoonPage
                pageTitle="Reviews"
                icon={MessageSquareWarning}
                title="Review moderation is on the way"
                description="You’ll be able to hide and unhide abusive reviews here."
              />
            ),
          },
        ],
      },
      ...devRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
