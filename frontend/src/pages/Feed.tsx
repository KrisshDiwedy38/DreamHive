import { Bell, Search } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useDashboard, useGet, usePages } from '../api/queries'
import type { PersonCard, Post } from '../api/types'
import { Composer } from '../components/Composer'
import { HexRow } from '../components/Hex'
import { useUnread } from '../components/Layout'
import { Page } from '../components/Page'
import { PersonRow } from '../components/People'
import { PostCard } from '../components/PostCard'
import { Empty, ShowMore, TryAgain, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { addDays, inWords, plural, capitalize, weekdayIndex, weekStart } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import s from './Social.module.css'

export function FeedPage() {
  const phone = useIsPhone()
  const { state, key } = useLocation()
  const [tab, setTab] = useState<'following' | 'everyone'>('following')
  const feed = usePages<Post>(['feed', tab], `/feed?tab=${tab}`)
  const list = waiting(feed) ?? (
    <>
      {feed.rows.map((post) => <PostCard key={post.id} post={post} />)}
      {!feed.rows.length && <EmptyFeed following={tab === 'following'} />}
      <ShowMore query={feed} />
    </>
  )
  const tabs = (
    <div className={ui.tabs}>
      {(['following', 'everyone'] as const).map((one) => (
        <button key={one} aria-pressed={tab === one} className={cx(tab === one && ui.on)} onClick={() => setTab(one)}>{capitalize(one)}</button>
      ))}
    </div>
  )
  if (phone) return <Page title="Feed" phoneActions={<FeedIcons />}>{tabs}{list}</Page>
  return (
    <Page title="Feed">
      <div className={ui.two}>
        <div>
          {/* The key makes "Post about it" start a new one, even from the feed itself. */}
          <Composer key={state ? key : 'empty'} startText={state?.text} startMilestone={state?.milestoneId} />
          {tabs}{list}
        </div>
        <aside className={ui.stack}><YourStreak /><Suggested /></aside>
      </div>
    </Page>
  )
}

function FeedIcons() {
  const unread = useUnread(true)
  return (
    <>
      <Link to="/explore" className={ui.icon} aria-label="Search"><Search aria-hidden /></Link>
      <Link to="/notifications" className={cx(ui.icon, s.bell)} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
        <Bell aria-hidden />{unread > 0 && <em>{unread > 99 ? '99+' : unread}</em>}
      </Link>
    </>
  )
}

function EmptyFeed({ following }: { following: boolean }) {
  const phone = useIsPhone()
  if (!following) return <Empty pose="building" title="Nobody has posted yet" text="Go first. Say what you worked on today." />
  return (
    <>
      <Empty pose="building" title="Your feed is quiet" text="Follow a few people and their updates show up here." />
      {phone && <Suggested />}
    </>
  )
}

function YourStreak() {
  const { data } = useDashboard()
  if (!data) return null
  const monday = weekStart(data.today)
  const levels = Array.from({ length: 7 }, (_, index) =>
    data.days.find((day) => day.date === addDays(monday, index))?.level ?? 0)
  const left = data.habits.filter((habit) => !habit.done_today).length
  const rest = !data.habits.length ? 'No habits yet.' : left ? `${capitalize(inWords(left))} ${left === 1 ? 'habit' : 'habits'} left today.` : 'All done for today.'
  return (
    <section>
      <h2>Your streak</h2>
      <div className={s.streak}><HexRow levels={levels} r={18} outlined={weekdayIndex(data.today)} /></div>
      <p className={ui.soft}>{plural(data.streak, 'day')}. {rest}</p>
    </section>
  )
}

export function Suggested() {
  const phone = useIsPhone()
  const query = useGet<PersonCard[]>(['suggested'], '/people/suggested')
  const { data } = query
  if (query.isError && !data) return <TryAgain what="people to follow" retry={() => void query.refetch()} />
  if (!data?.length) return null
  return (
    <section>
      <h2 className={cx(phone && s.section)}>People to follow</h2>
      {data.slice(0, phone ? 6 : 3).map((person) => <PersonRow key={person.username} person={person} />)}
    </section>
  )
}
