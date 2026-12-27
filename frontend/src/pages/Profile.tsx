import { Calendar, ChevronRight, Hexagon, ListChecks, NotebookPen, Settings, SquareKanban, User } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useGet, useMe, usePages, useUser } from '../api/queries'
import type { CalendarEvent, Day, Goal, PersonCard, Post, Profile, PublicTodo } from '../api/types'
import { GoalCells, HexCalendar, HexRow } from '../components/Hex'
import { Page } from '../components/Page'
import { FollowButton, PersonRow } from '../components/People'
import { copyLink, PostCard } from '../components/PostCard'
import { Avatar, Checkbox, Empty, isMissing, Menu, ShowMore, VisTag, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { clockTime, doneDay, dueLabel, monthName, plural, shortDate } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import { nextLine, streakTitle } from './Dashboard'
import { NotFoundPage } from './NotFound'
import s from './Social.module.css'

/** What everyone sees. Your own profile shows the same, so you can check it. */
export function ProfilePage() {
  const username = useParams().username!.toLowerCase()
  const phone = useIsPhone()
  const query = useGet<Profile>(['person', username], `/u/${username}`)
  if (isMissing(query.error)) return <NotFoundPage />
  const wait = waiting(query)
  if (wait) return <Page title={username} heading={null}>{wait}</Page>
  return phone ? <PhoneProfile key={username} person={query.data!} /> : <DeskProfile person={query.data!} />
}

const shareMenu = (person: Profile) => (
  <Menu label={`More for ${person.display_name}`} items={[{ label: 'Copy link', onClick: () => copyLink(`/${person.username}`) }]} />
)

function About({ person }: { person: Profile }) {
  return (
    <>
      {person.bio && <p className={s.bio}>{person.bio}</p>}
      {person.link && <a className={cx(ui.link, s.siteLink)} href={person.link} target="_blank" rel="noopener noreferrer nofollow">{person.link.replace(/^https?:\/\//, '').replace(/\/$/, '')}</a>}
      <p className={cx(s.counts, ui.num)}>
        <Link to={`/${person.username}/followers`}><b>{person.follower_count.toLocaleString('en')}</b> {person.follower_count === 1 ? 'follower' : 'followers'}</Link>
        <Link to={`/${person.username}/following`}><b>{person.following_count.toLocaleString('en')}</b> following</Link>
      </p>
    </>
  )
}

function DeskProfile({ person }: { person: Profile }) {
  return (
    <Page title={person.display_name} heading={null}>
      <div className={s.top}>
        <Avatar person={person} size="l" />
        <div><h1>{person.display_name}</h1><p>@{person.username}, level {person.level}</p></div>
        <div className={cx(ui.row, ui.end)}>
          {person.is_me ? <Link to="/settings/profile" className={cx(ui.btn, ui.white)}>Edit profile</Link> : <FollowButton person={person} small={false} />}
          {shareMenu(person)}
        </div>
      </div>
      <About person={person} />
      <div className={ui.two}>
        <div className={ui.stack}>
          <section className={ui.panel}><Habits person={person} /></section>
          <section><h2>Posts</h2><Posts person={person} /></section>
        </div>
        <aside><Goals person={person} /></aside>
      </div>
    </Page>
  )
}

function PhoneProfile({ person }: { person: Profile }) {
  const me = useMe()
  const [tab, setTab] = useState<'Habits' | 'Posts' | 'Goals'>('Habits')
  const back = !me ? undefined : person.is_me ? { to: '/you', label: 'You' } : { to: '/feed', label: 'Feed' }
  return (
    <Page title={person.display_name} heading={null} phoneBack={back} backActions={shareMenu(person)}>
      <div className={s.phoneTop} style={back ? undefined : { paddingTop: 20 }}>
        <Avatar person={person} size="l" />
        <div><h1>{person.display_name}</h1><span className={ui.soft} style={{ fontSize: 15 }}>@{person.username}, level {person.level}</span></div>
      </div>
      <div style={{ padding: '0 20px' }}>
        <About person={person} />
        <div style={{ marginTop: 14 }}>
          {person.is_me ? <Link to="/settings/profile" className={cx(ui.btn, ui.white, ui.wide)}>Edit profile</Link> : <FollowButton person={person} wide small={false} />}
        </div>
      </div>
      <div className={ui.tabs} style={{ marginTop: 12 }}>
        {(['Habits', 'Posts', 'Goals'] as const).map((one) => (
          <button key={one} aria-pressed={tab === one} className={cx(tab === one && ui.on)} onClick={() => setTab(one)}>{one}</button>
        ))}
      </div>
      {tab === 'Habits' && <><section className={s.pad}><Habits person={person} /></section><Goals person={person} compact /></>}
      {tab === 'Posts' && <Posts person={person} />}
      {tab === 'Goals' && <Goals person={person} />}
    </Page>
  )
}

function Habits({ person }: { person: Profile }) {
  const phone = useIsPhone()
  const query = useGet<{ count: number; streak: number; days: Day[] }>(['person', person.username, 'habits'], `/u/${person.username}/habits`)
  const wait = waiting(query)
  if (wait) return wait
  const { count, streak, days } = query.data!
  const title = plural(count, 'public habit')
  return (
    <>
      {phone ? <h2>{title}</h2> : <div className={ui.head}><h2>Habits</h2><span className={ui.soft}>{title}</span></div>}
      {/* The last day in the list is today, where they live. */}
      <div style={{ marginTop: phone ? 14 : 18 }}>
        <HexCalendar days={days} today={days[days.length - 1].date} label={`Public habits, ${streakTitle(streak)}`} weeks={phone ? 13 : undefined} dayLabels={!phone} />
      </div>
    </>
  )
}

function Posts({ person }: { person: Profile }) {
  const posts = usePages<Post>(['person-posts', person.username], `/u/${person.username}/posts`)
  return waiting(posts) ?? (
    <>
      {posts.rows.map((post) => <PostCard key={post.id} post={post} />)}
      {!posts.rows.length && <Empty title="No posts yet" text={person.is_me ? 'Say what you worked on today.' : undefined} />}
      <ShowMore query={posts} />
    </>
  )
}

/** Goals, and under them the calendar and to-dos if this person made those public. */
function Goals({ person, compact }: { person: Profile; compact?: boolean }) {
  const me = useMe()
  const phone = useIsPhone()
  const path = `/u/${person.username}`
  const goals = useGet<Goal[]>(['person', person.username, 'goals'], `${path}/goals`)
  const events = useGet<CalendarEvent[]>(['person', person.username, 'events'], `${path}/events`).data ?? []
  const todos = useGet<PublicTodo[]>(['person', person.username, 'todos'], `${path}/todos`).data ?? []
  const line = (goal: Goal) => (goal.completed_at ? `Finished in ${monthName(doneDay(goal.completed_at, me?.time_zone))}` : nextLine(goal))
  const heading = (text: string) => <h2 className={cx(phone && s.section)}>{text}</h2>
  const when = (event: CalendarEvent) => {
    const day = me ? dueLabel(event.first_day, me.today) : shortDate(event.first_day)
    return event.all_day || !me ? day : `${day}, ${clockTime(event.start_at!)}`
  }
  return waiting(goals) ?? (
    <>
      <section>
        {heading('Goals')}
        {goals.data!.map((goal) => compact ? (
          <Link key={goal.id} to={`/goals/${goal.id}`} className={s.link} style={{ height: 60 }}>
            <span className={ui.clamp}>{goal.title}</span><GoalCells goal={goal} r={12} perRow={6} />
          </Link>
        ) : (
          <Link key={goal.id} to={`/goals/${goal.id}`} className={s.goal}>
            <b className={ui.clamp}>{goal.title}</b><div className={cx(ui.soft, ui.clamp)}>{line(goal)}</div>
            <div className={s.cells}><GoalCells goal={goal} r={13} perRow={9} /><span className={cx(ui.soft, ui.num)}>{goal.total_count > 0 && `${goal.done_count} of ${goal.total_count}`}</span></div>
          </Link>
        ))}
        {!goals.data!.length && <p className={ui.soft} style={{ padding: phone ? '4px 20px' : '12px 0' }}>No public goals right now.</p>}
      </section>
      {events.length > 0 && (
        <section className={s.extra}>
          {heading('Coming up')}
          {events.map((event) => <div key={event.id} className={s.goal}><b>{event.title}</b><div className={ui.soft}>{when(event)}</div></div>)}
        </section>
      )}
      {todos.length > 0 && (
        <section className={s.extra}>
          {heading('To-do')}
          <ul>
            {todos.map((todo) => (
              <li key={todo.id} className={cx(ui.line, todo.done && ui.done)}>
                <Checkbox checked={todo.done} label={todo.title} /><span className={ui.lineText}>{todo.title}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

export function PeoplePage({ list }: { list: 'followers' | 'following' }) {
  const username = useParams().username!.toLowerCase()
  const person = useGet<Profile>(['person', username], `/u/${username}`)
  const people = usePages<PersonCard>(['people', username, list], `/u/${username}/${list}`)
  if (isMissing(people.error)) return <NotFoundPage />
  const name = person.data?.display_name ?? `@${username}`
  return (
    <Page title={list === 'followers' ? 'Followers' : 'Following'} back={{ to: `/${username}`, label: name }}>
      <div style={{ maxWidth: 820, marginTop: 12 }}>
        {waiting(people) ?? (
          <>
            {people.rows.map((one) => <PersonRow key={one.username} person={one} />)}
            {!people.rows.length && <Empty pose="walking" title={list === 'followers' ? 'No followers yet' : `${name} isn't following anyone yet`} />}
            <ShowMore query={people} />
          </>
        )}
      </div>
    </Page>
  )
}

/** The last tab on phones. Laptops have all of this in the sidebar. */
export function YouPage() {
  const me = useUser()
  const phone = useIsPhone()
  const navigate = useNavigate()
  if (!phone) return <Navigate to={`/${me.username}`} replace />
  const filled = Math.floor((me.xp_in_level / me.xp_for_next_level) * 10)
  const row = (to: string, icon: ReactNode, label: string, end: ReactNode) => (
    <Link to={to} className={s.link}>{icon}{label}{end}</Link>
  )
  const more = <ChevronRight aria-hidden />
  return (
    <Page
      title="You"
      heading={null}
    >
      <div className={s.phoneTop} style={{ paddingTop: 16 }}>
        <Avatar person={me} size="m" />
        <div className={ui.grow}><h1 style={{ fontSize: 26 }}>{me.display_name}</h1><span className={ui.soft} style={{ fontSize: 15 }}>@{me.username}</span></div>
        <button className={ui.icon} aria-label="Settings" onClick={() => navigate('/settings')}><Settings aria-hidden /></button>
      </div>
      <div className={s.level}>
        <b>Level {me.level}</b>
        <p className={cx(ui.soft, ui.num)} style={{ margin: '2px 0 10px' }}>{me.xp_in_level.toLocaleString('en')} of {me.xp_for_next_level.toLocaleString('en')} XP to level {me.level + 1}</p>
        <HexRow levels={Array.from({ length: 10 }, (_, index) => (index < filled ? 3 : 0))} r={16} fit />
      </div>
      {row('/journal', <NotebookPen aria-hidden />, 'Journal', <VisTag isPublic={false} />)}
      {row('/calendar', <Calendar aria-hidden />, 'Calendar', <VisTag isPublic={me.privacy.calendar === 'public'} />)}
      {row('/todo', <ListChecks aria-hidden />, 'All to-dos', <VisTag isPublic={me.privacy.todos === 'public'} />)}
      {row('/habits', <Hexagon aria-hidden />, 'Habit history', <VisTag isPublic={me.privacy.habits === 'public'} />)}
      {row('/boards', <SquareKanban aria-hidden />, 'Boards', <VisTag isPublic={false} />)}
      {row(`/${me.username}`, <User aria-hidden />, 'Your public profile', more)}
      {row('/settings', <Settings aria-hidden />, 'Settings', more)}
    </Page>
  )
}
