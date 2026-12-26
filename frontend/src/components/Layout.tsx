import {
  Bell, Calendar, Compass, Hexagon, House, LayoutDashboard, ListChecks, NotebookPen, Plus,
  Settings, SquareKanban, Target, User, type LucideIcon,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { api } from '../api/client'
import { useMe, useMeQuery } from '../api/queries'
import { queryClient } from '../api/queryClient'
import { session } from '../api/session'
import { cx } from '../lib/cx'
import { dayIn } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import { applyTheme } from '../lib/theme'
import { addSheet, toast } from '../lib/ui'
import ui from '../styles/ui.module.css'
import { AddSheet } from './AddSheet'
import { loadBob } from './Bob'
import s from './Layout.module.css'
import { Avatar, Broken, Loading } from './ui'
import { WinMoment } from './WinMoment'

/** Wraps every page. Finds out who is here before showing anything. */
export function Root() {
  const query = useMeQuery()
  const theme = query.data?.theme
  useEffect(() => {
    if (theme) applyTheme(theme)
  }, [theme])
  useNewDay(query.data?.time_zone, query.data?.today)
  useEffect(() => void loadBob('tangled').catch(() => {}), []) // He has to be here before the internet goes.

  if (query.data === undefined) {
    return query.isError ? <Broken error={query.error} retry={() => void query.refetch()} /> : <Loading />
  }
  return (
    <>
      <ScrollRestoration />
      <Outlet />
      <WinMoment />
      <Toast />
    </>
  )
}

/** Load everything again when the date changes while the app is open. */
function useNewDay(zone?: string, today?: string) {
  useEffect(() => {
    if (!zone || !today) return
    const check = () => {
      if (dayIn(zone, new Date()) !== today) void queryClient.invalidateQueries()
    }
    const timer = setInterval(check, 30_000)
    return () => clearInterval(timer)
  }, [zone, today])
}

function Toast() {
  const message = toast.use()
  return <div role="status">{message && <div className={s.toast}>{message}</div>}</div>
}

export function RequireLogin() {
  const me = useMe()
  const { pathname, search } = useLocation()
  if (me) return <Outlet />
  const next = pathname === '/' ? '' : `?next=${encodeURIComponent(pathname + search)}`
  return <Navigate to={`/login${next}`} replace state={{ expired: session.expired }} />
}

export const useUnread = (enabled: boolean) => {
  const query = useQuery({
    queryKey: ['unread'],
    queryFn: () => api.get<{ count: number }>('/notifications/unread-count'),
    enabled,
    refetchInterval: 30_000, // Stops by itself while the tab is hidden.
  })
  return query.data?.count ?? 0
}

/** The app around a page: sidebar on laptops, icons on tablets, tabs on phones. */
export function Shell() {
  const me = useMe()
  const phone = useIsPhone()
  if (!me) return <VisitorShell />
  if (phone) return <><Outlet /><PhoneTabs /><AddSheet /></>
  return (
    <div className={s.app}>
      <SkipLink />
      <Sidebar />
      <Outlet />
    </div>
  )
}

const SkipLink = () => <a href="#main" className={cx(ui.btn, s.skip)}>Skip to the page</a>

function Sidebar() {
  const me = useMe()!
  const unread = useUnread(true)
  return (
    <nav className={s.side} aria-label="Main">
      <Link to="/dashboard" className={s.brand}><img className="logo" src="/logo.png" alt="" /><span>DreamHive</span></Link>
      <NavItem to="/feed" icon={House} label="Feed" also="/post/" />
      <NavItem to="/explore" icon={Compass} label="Explore" />
      <NavItem to="/notifications" icon={Bell} label="Notifications" count={unread} />
      <div className={s.gap} />
      <NavItem to="/dashboard" icon={LayoutDashboard} label="Dashboard" />
      <NavItem to="/goals" icon={Target} label="Goals" />
      <NavItem to="/boards" icon={SquareKanban} label="Boards" />
      <NavItem to="/todo" icon={ListChecks} label="To-do" />
      <NavItem to="/calendar" icon={Calendar} label="Calendar" />
      <NavItem to="/habits" icon={Hexagon} label="Habits" />
      <NavItem to="/journal" icon={NotebookPen} label="Journal" />
      <div className={s.gap} />
      <NavItem to={`/${me.username}`} icon={User} label="Profile" />
      <NavItem to="/settings" icon={Settings} label="Settings" />
      <Link to={`/${me.username}`} className={s.me}>
        <Avatar person={me} />
        <div>{me.display_name}<small>Level {me.level}</small></div>
      </Link>
    </nav>
  )
}

function NavItem({ to, icon: Icon, label, count = 0, also }: {
  to: string; icon: LucideIcon; label: string; count?: number; also?: string
}) {
  const { pathname } = useLocation()
  return (
    <NavLink to={to} title={label} className={cx(s.nav, also && pathname.startsWith(also) && s.on)}>
      <Icon aria-hidden /><span>{label}</span>
      {count > 0 && <span className={s.count} aria-label={`${count} unread`}>{count > 99 ? '99+' : count}</span>}
    </NavLink>
  )
}

/** Screens with their own button at the bottom. */
const NO_TABS = /^\/(post|habits|journal)\/./
/** Which tab each page belongs to. Anything not listed is someone's profile, under Feed. */
const TAB_OF: Record<string, string> = {
  dashboard: 'today', goals: 'goals', boards: 'goals', you: 'you', settings: 'you', habits: 'you',
  journal: 'you', calendar: 'you', todo: 'you',
}

function PhoneTabs() {
  const me = useMe()
  const { pathname } = useLocation()
  if (NO_TABS.test(pathname)) return null
  const first = pathname.split('/')[1]
  const current = TAB_OF[first] ?? (first === me?.username ? 'you' : 'feed')
  const tab = (name: string, to: string, Icon: LucideIcon, label: string) => (
    <Link to={to} className={cx(current === name && s.on)} aria-current={current === name ? 'page' : undefined}>
      <Icon aria-hidden />{label}
    </Link>
  )
  return (
    <nav className={s.tabs} aria-label="Main">
      {tab('today', '/dashboard', Hexagon, 'Today')}
      {tab('feed', '/feed', House, 'Feed')}
      <button type="button" className={s.add} aria-label="Add" onClick={() => addSheet.set({ kind: 'update' })}>
        <Plus aria-hidden />
      </button>
      {tab('goals', '/goals', Target, 'Goals')}
      {tab('you', '/you', User, 'You')}
    </nav>
  )
}

/** Public pages for people who aren't logged in. */
function VisitorShell() {
  const { pathname } = useLocation()
  return (
    <>
      <header className={s.top}>
        <Link to="/signup" className={s.brand}><img className="logo" src="/logo.png" alt="" /><span>DreamHive</span></Link>
        <Link to={`/login?next=${encodeURIComponent(pathname)}`} className={cx(ui.btn, ui.small, ui.white)}>Log in</Link>
        <Link to="/signup" className={cx(ui.btn, ui.small)}>Join</Link>
      </header>
      <div className={s.visitor} style={{ maxWidth: 1240 }}><Outlet /></div>
    </>
  )
}
