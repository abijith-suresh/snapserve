import { BadgeCheck, CalendarDays, MessageSquareWarning } from 'lucide-react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from '@/components/layout/app-shell'
import { PageLoading } from '@/components/states/states'
import { AccountPage } from '@/features/account/account-page'
import { ForgotPasswordPage } from '@/features/auth/forgot-password-page'
import { GuestOnly, RequireRole } from '@/features/auth/guards'
import { LoginPage } from '@/features/auth/login-page'
import { ResetPasswordPage } from '@/features/auth/reset-password-page'
import { SignupPage } from '@/features/auth/signup-page'
import { BookPage } from '@/features/booking/book-page'
import { BookingPage } from '@/features/booking/booking-page'
import { ProPage } from '@/features/discovery/pro-page'
import { SearchPage } from '@/features/discovery/search-page'
import { HoursPage } from '@/features/pro/hours-page'
import { OfferingEditorPage } from '@/features/pro/offering-editor-page'
import { OnboardingPage } from '@/features/pro/onboarding-page'
import { ProfilePage } from '@/features/pro/profile-page'
import { RequireOnboarded } from '@/features/pro/require-onboarded'
import { ServicesPage } from '@/features/pro/services-page'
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
      { path: 'pros', element: <SearchPage /> },
      { path: 'pros/:proId', element: <ProPage /> },
      // Open to signed-in people too: an emailed link must work in a browser with a session.
      { path: 'forgot-password', element: <ForgotPasswordPage /> },
      { path: 'reset-password', element: <ResetPasswordPage /> },
      {
        element: <GuestOnly />,
        children: [
          { path: 'login', element: <LoginPage /> },
          { path: 'signup', element: <SignupPage /> },
          { path: 'become-a-pro', element: <SignupPage defaultRole="PROVIDER" /> },
        ],
      },
      {
        element: <RequireRole roles={['CUSTOMER', 'PROVIDER', 'ADMIN']} />,
        children: [
          { path: 'account', element: <AccountPage /> },
          // Guests log in and come straight back to their choices; other roles are told why not.
          { path: 'pros/:proId/book', element: <BookPage /> },
        ],
      },
      {
        element: <RequireRole roles={['CUSTOMER']} />,
        children: [
          { path: 'bookings', element: <CustomerBookingsPage /> },
          { path: 'bookings/:bookingId', element: <BookingPage /> },
        ],
      },
      {
        element: <RequireRole roles={['PROVIDER']} />,
        children: [
          { path: 'pro/onboarding', element: <OnboardingPage /> },
          {
            // Everything else in the pro area waits until onboarding is finished.
            element: <RequireOnboarded />,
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
              { path: 'pro/services', element: <ServicesPage /> },
              { path: 'pro/services/new', element: <OfferingEditorPage /> },
              { path: 'pro/services/:offeringId', element: <OfferingEditorPage /> },
              { path: 'pro/hours', element: <HoursPage /> },
              { path: 'pro/profile', element: <ProfilePage /> },
            ],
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
