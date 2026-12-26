import { createBrowserRouter, Navigate } from 'react-router'
import { RequireLogin, Root, Shell } from './components/Layout'
import { LoginPage, NewPasswordPage, ResetPage, SignupPage, VerifyEmailPage } from './pages/Auth'
import { CalendarPage } from './pages/Calendar'
import { DashboardPage } from './pages/Dashboard'
import { ExplorePage } from './pages/Explore'
import { FeedPage } from './pages/Feed'
import { GoalPage } from './pages/GoalPage'
import { GoalsPage } from './pages/Goals'
import { HabitPage, HabitsPage } from './pages/Habits'
import { JournalPage } from './pages/Journal'
import { CrashPage, NotFoundPage } from './pages/NotFound'
import { NotificationsPage } from './pages/Notifications'
import { OnboardingPage } from './pages/Onboarding'
import { PostPage } from './pages/PostPage'
import { PeoplePage, ProfilePage, YouPage } from './pages/Profile'
import { SettingsPage } from './pages/Settings'
import { TodoPage } from './pages/Todo'

// Boards bring the drag library along, so they load when someone opens one.
const board = async () => ({ Component: (await import('./pages/Boards')).BoardPage })
const boards = async () => ({ Component: (await import('./pages/Boards')).BoardsPage })

export const router = createBrowserRouter([
  {
    Component: Root,
    ErrorBoundary: CrashPage,
    HydrateFallback: () => null,
    children: [
      { path: '/signup', Component: SignupPage },
      { path: '/login', Component: LoginPage },
      { path: '/reset', Component: ResetPage },
      { path: '/reset/:uid/:token', Component: NewPasswordPage },
      { path: '/verify-email', Component: VerifyEmailPage },
      {
        Component: RequireLogin,
        children: [
          { path: '/', element: <Navigate to="/dashboard" replace /> },
          { path: '/onboarding', Component: OnboardingPage },
          {
            Component: Shell,
            children: [
              { path: '/dashboard', Component: DashboardPage },
              { path: '/feed', Component: FeedPage },
              { path: '/explore', Component: ExplorePage },
              { path: '/notifications', Component: NotificationsPage },
              { path: '/goals', Component: GoalsPage },
              { path: '/boards', lazy: boards },
              { path: '/boards/:id', lazy: board },
              { path: '/todo', Component: TodoPage },
              { path: '/calendar', Component: CalendarPage },
              { path: '/habits', Component: HabitsPage },
              { path: '/habits/:id', Component: HabitPage },
              { path: '/journal', Component: JournalPage },
              { path: '/journal/:date', Component: JournalPage },
              { path: '/settings', Component: SettingsPage },
              { path: '/settings/:section', Component: SettingsPage },
              { path: '/you', Component: YouPage },
            ],
          },
        ],
      },
      {
        // Visitors can open these too.
        Component: Shell,
        children: [
          { path: '/goals/:id', Component: GoalPage },
          { path: '/post/:id', Component: PostPage },
          { path: '/:username', Component: ProfilePage },
          { path: '/:username/followers', element: <PeoplePage list="followers" /> },
          { path: '/:username/following', element: <PeoplePage list="following" /> },
          { path: '*', Component: NotFoundPage },
        ],
      },
    ],
  },
])
