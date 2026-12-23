import { createBrowserRouter, Navigate, type RouteObject, useLocation } from 'react-router'
import { AppShell } from '@/components/layout/app-shell'
import { PageLoading } from '@/components/states/states'
import { AddressPage } from '@/features/account/address-page'
import { DetailsPage } from '@/features/account/details-page'
import { PasswordPage } from '@/features/account/password-page'
import { CategoriesPage, CitiesPage } from '@/features/admin/catalog-pages'
import { ConsoleLayout } from '@/features/admin/console-layout'
import { OverviewPage } from '@/features/admin/overview-page'
import { PeoplePage } from '@/features/admin/people-page'
import { ProsPage } from '@/features/admin/pros-page'
import { ReviewsPage } from '@/features/admin/reviews-page'
import { ForgotPasswordPage } from '@/features/auth/forgot-password-page'
import { GuestOnly, RequireRole, VisitorOnly } from '@/features/auth/guards'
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
import { MyReviewsPage } from '@/features/review/my-reviews-page'
import { PreferencesPage } from '@/features/settings/preferences-page'
import { SettingsLayout } from '@/features/settings/settings-layout'
import { CustomerBookingsPage } from '@/pages/homes/customer-bookings-page'
import { ProBookingsPage } from '@/pages/homes/pro-bookings-page'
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

/** An address from before settings, sent on to where its page lives now. */
function Moved({ from, to }: { from: string; to: string }) {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={{ pathname: pathname.replace(from, to), search, hash }} replace />
}

const movedRoutes: RouteObject[] = [
  ['account', 'settings/details'],
  ['pro/profile', 'settings/profile'],
  ['pro/services', 'settings/services'],
  ['pro/services/*', 'settings/services'],
  ['pro/hours', 'settings/hours'],
].map(([path = '', to = '']) => ({
  path,
  element: <Moved from={path.replace('/*', '')} to={to} />,
}))

export const routes: RouteObject[] = [
  {
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <PageLoading />,
    children: [
      {
        index: true,
        element: (
          <VisitorOnly>
            <LandingPage />
          </VisitorOnly>
        ),
      },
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
          {
            path: 'settings',
            element: <SettingsLayout />,
            children: [
              { path: 'details', element: <DetailsPage /> },
              { path: 'password', element: <PasswordPage /> },
              { path: 'preferences', element: <PreferencesPage /> },
              {
                element: <RequireRole roles={['CUSTOMER']} />,
                children: [{ path: 'address', element: <AddressPage /> }],
              },
              {
                element: <RequireRole roles={['PROVIDER']} />,
                children: [
                  {
                    element: <RequireOnboarded />,
                    children: [
                      { path: 'profile', element: <ProfilePage /> },
                      { path: 'services', element: <ServicesPage /> },
                      { path: 'services/new', element: <OfferingEditorPage /> },
                      { path: 'services/:offeringId', element: <OfferingEditorPage /> },
                      { path: 'hours', element: <HoursPage /> },
                    ],
                  },
                ],
              },
            ],
          },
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
              { path: 'pro/bookings', element: <ProBookingsPage /> },
              { path: 'pro/bookings/:bookingId', element: <BookingPage /> },
              { path: 'pro/reviews', element: <MyReviewsPage /> },
            ],
          },
        ],
      },
      {
        element: <RequireRole roles={['ADMIN']} />,
        children: [
          {
            path: 'admin',
            element: <ConsoleLayout />,
            children: [
              { index: true, element: <OverviewPage /> },
              { path: 'pros', element: <ProsPage /> },
              { path: 'people', element: <PeoplePage /> },
              { path: 'reviews', element: <ReviewsPage /> },
              { path: 'categories', element: <CategoriesPage /> },
              { path: 'cities', element: <CitiesPage /> },
            ],
          },
        ],
      },
      ...movedRoutes,
      ...devRoutes,
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]

export const router = createBrowserRouter(routes)
