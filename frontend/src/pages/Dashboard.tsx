import { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useDashboard, useMarkHabit, useUser } from '../api/queries'
import type { CalendarEvent, Dashboard, Goal } from '../api/types'
import { Bob } from '../components/Bob'
import { GoalDialog } from '../components/GoalDialog'
import { HabitDialog } from '../components/HabitDialog'
import { GoalCells, HexCalendar, HexGrid, HexRow, HexWeek, type HexCell } from '../components/Hex'
import { Page } from '../components/Page'
import { PostCard } from '../components/PostCard'
import { TodoRow } from '../components/TodoRow'
import { Avatar, Checkbox, VisTag, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { clockTime, fullDate, inWords, plural } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import s from './Dashboard.module.css'

export function DashboardPage() {
  const me = useUser()
  const phone = useIsPhone()
  const query = useDashboard()
  if (!me.onboarding_done) return <Navigate to="/onboarding" replace />
  const wait = waiting(query)
  if (wait) return <Page title={phone ? 'Today' : 'Dashboard'} heading={null}>{wait}</Page>
  return phone ? <Today data={query.data!} /> : <Desk data={query.data!} />
}

export const streakTitle = (days: number) => `${days}-day streak`

/** The one handwritten line. A missed day is never a failure. */
function note({ streak, habits, days }: Dashboard) {
  if (!habits.length) return 'a fresh start. bob is excited.'
  if (habits.every((habit) => habit.done_today)) return 'everything done. bob is taking a nap.'
  if (streak === 0) return days.some((day) => day.done > 0) ? 'pick it back up today.' : 'day one starts with one.'
  if (streak < 3) return `${inWords(streak)} in a row. keep it going.`
  return `${inWords(streak)} in a row. bob is impressed.`
}

function Desk({ data }: { data: Dashboard }) {
  const me = useUser()
  const mark = useMarkHabit()
  const [adding, setAdding] = useState<'goal' | 'habit' | null>(null)
  const { habits, today } = data
  const done = habits.filter((habit) => habit.done_today).length
  const next = nextEvent(data.events)

  return (
    <Page title="Dashboard" heading={fullDate(today)}>
      <p className={ui.note} style={{ marginTop: 8 }}>{note(data)}</p>
      <QuickPost />
      <div className={s.cols}>
        <div>
          <section className={ui.panel}>
            <div className={ui.head}><h2>Habits</h2><VisTag isPublic={me.privacy.habits === 'public'} /></div>
            <div className={s.sum}>
              <span className={s.big}>{streakTitle(data.streak)}</span>
              {habits.length > 0 && <span className={ui.soft}>{done} of {habits.length} done today</span>}
            </div>
            <HexCalendar days={data.days} today={today} label={`Habits done each day, ${streakTitle(data.streak)}`} months dayLabels />
            {habits.length > 0 ? (
              <ul className={s.habits}>
                {habits.map((habit) => (
                  <li key={habit.id} className={cx(habit.done_today && s.done)}>
                    <Checkbox checked={habit.done_today} label={habit.name} onChange={(value) => mark.mutate({ habit, today, done: value })} />
                    <Link to={`/habits/${habit.id}`} className={ui.clamp}>{habit.name}</Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className={s.habits} style={{ display: 'flex', alignItems: 'center' }}>
                <span className={ui.soft}>No habits yet. Start with a small one.</span>
                <button className={ui.link} onClick={() => setAdding('habit')}>Add habit</button>
              </div>
            )}
          </section>
          <section>
            <div className={ui.head}><h2>Goals</h2><button className={ui.link} onClick={() => setAdding('goal')}>Add goal</button></div>
            {data.goals.length
              ? <ul>{data.goals.map((goal) => <GoalLine key={goal.id} goal={goal} />)}</ul>
              : <p className={ui.sub}>No goals yet. What are you building first?</p>}
          </section>
          <section>
            <div className={ui.head}><h2>From people you follow</h2><Link to="/feed" className={ui.link}>Open feed</Link></div>
            {data.posts.length ? (
              <div className={s.posts}>{data.posts.map((post) => <PostCard key={post.id} post={post} look="panel" />)}</div>
            ) : (
              <p className={ui.sub}>Nothing here yet. <Link to="/explore" className={ui.link} style={{ fontSize: 16 }}>Find people to follow</Link></p>
            )}
          </section>
        </div>
        <aside>
          <section>
            <div className={ui.head}><h2>Today</h2><VisTag isPublic={me.privacy.calendar === 'public'} /></div>
            <div style={{ marginTop: 12 }}>
              {data.events.map((event) => (
                <div key={event.id} className={cx(s.event, event === next && s.now)}>
                  <span className={ui.num}>{event.all_day ? 'All day' : clockTime(event.start_at!)}</span><b>{event.title}</b>
                </div>
              ))}
              {!data.events.length && <p className={ui.soft}>Nothing planned. <Link to="/calendar" className={ui.link}>Open calendar</Link></p>}
            </div>
          </section>
          <section>
            <div className={ui.head}><h2>To-do</h2><VisTag isPublic={me.privacy.todos === 'public'} /></div>
            <ul style={{ marginTop: 8 }}>{data.todos.map((todo) => <TodoRow key={todo.id} todo={todo} plain />)}</ul>
            {!data.todos.length && <p className={ui.soft} style={{ marginTop: 12 }}>Nothing due today. <Link to="/todo" className={ui.link}>Open to-do</Link></p>}
          </section>
          <section className={s.level}>
            <h2>Level {data.level}</h2>
            <LevelProgress level={data} r={12} />
          </section>
        </aside>
      </div>
      {adding === 'goal' && <GoalDialog onClose={() => setAdding(null)} />}
      {adding === 'habit' && <HabitDialog onClose={() => setAdding(null)} />}
    </Page>
  )
}

/** Ten cells for the way to the next level. */
export function LevelProgress({ level, r }: {
  level: { level: number; xp_in_level: number; xp_for_next_level: number }; r: number
}) {
  const filled = Math.floor((level.xp_in_level / level.xp_for_next_level) * 10)
  return (
    <>
      <p className={cx(ui.soft, ui.num)} style={{ margin: '4px 0 12px' }}>
        {level.xp_in_level.toLocaleString('en')} of {level.xp_for_next_level.toLocaleString('en')} XP to level {level.level + 1}
      </p>
      <HexRow levels={Array.from({ length: 10 }, (_, index) => (index < filled ? 3 : 0))} r={r} fit />
    </>
  )
}

/** Writes the first words here, and the feed's composer takes it from there. */
function QuickPost() {
  const navigate = useNavigate()
  const [text, setText] = useState('')
  return (
    <form
      className={s.compose}
      onSubmit={(event) => {
        event.preventDefault()
        navigate('/feed', { state: { text } })
      }}
    >
      <input className={cx(ui.input, s.input)} value={text} maxLength={1000} placeholder="What did you work on?" aria-label="What did you work on?" onChange={(e) => setText(e.target.value)} />
      <button className={cx(ui.btn, ui.tall)}>Post update</button>
    </form>
  )
}

export const nextLine = (goal: Goal) => {
  if (goal.next_milestone) return `Next: ${goal.next_milestone.title}`
  return goal.total_count ? 'All milestones done' : 'Add a first milestone'
}

function GoalLine({ goal }: { goal: Goal }) {
  return (
    <li>
      <Link to={`/goals/${goal.id}`} className={s.goal}>
        <div><b className={ui.clamp}>{goal.title}</b><div className={cx(ui.soft, ui.clamp)}>{nextLine(goal)}</div></div>
        <div className={s.cells}>
          <GoalCells goal={goal} r={12} perRow={8} />
          <span className={cx(ui.soft, ui.num)}>{goal.total_count > 0 && `${goal.done_count} of ${goal.total_count}`}</span>
        </div>
      </Link>
    </li>
  )
}

/** The event that's on now, or the next one today. */
function nextEvent(events: CalendarEvent[]) {
  const now = Date.now()
  return events.find((event) => !event.all_day && Date.parse(event.end_at!) > now)
}

function startsIn(event: CalendarEvent) {
  const minutes = Math.round((Date.parse(event.start_at!) - Date.now()) / 60_000)
  if (minutes <= 0) return 'now'
  if (minutes < 60) return `in ${minutes} min`
  return `in ${plural(Math.round(minutes / 60), 'hour')}`
}

function Today({ data }: { data: Dashboard }) {
  const me = useUser()
  const navigate = useNavigate()
  const mark = useMarkHabit()
  const [adding, setAdding] = useState(false)
  const { habits, today } = data
  const next = nextEvent(data.events)
  const open = data.todos.filter((todo) => !todo.done)
  const cells: HexCell[] = [
    ...habits.map((habit): HexCell => ({
      key: habit.id,
      label: habit.name,
      look: habit.done_today ? 'done' : 'hold',
      name: `${habit.name}, ${habit.done_today ? 'done today' : 'not done yet'}`,
      onClick: () => navigate(`/habits/${habit.id}`),
      onHold: habit.done_today ? undefined : () => mark.mutate({ habit, today, done: true }),
    })),
    { key: 'add', label: 'Add habit', look: 'add', small: '+', onClick: () => setAdding(true) },
  ]
  return (
    <Page
      title="Today" heading={data.streak > 0 ? streakTitle(data.streak) : 'Today'} sub={fullDate(today)}
      phoneActions={<Link to="/you" className={s.avatarLink} aria-label="You"><Avatar person={me} /></Link>}
    >
      <HexWeek days={data.days} today={today} />
      <div className={s.hero}><HexGrid cells={cells} columns={2} r={77} /></div>
      {next && (
        <Link to="/calendar" className={s.next}>
          <span className={ui.num}>{clockTime(next.start_at!)}</span><b>{next.title}</b><span>{startsIn(next)}</span>
        </Link>
      )}
      <section className={s.left}>
        <div className={cx(ui.head, s.leftHead)}>
          <h2>{open.length ? `${plural(open.length, 'to-do')} left` : 'Nothing left today'}</h2>
          <VisTag isPublic={me.privacy.todos === 'public'} />
        </div>
        {open.length ? <ul>{open.map((todo) => <TodoRow key={todo.id} todo={todo} />)}</ul> : (
          <div style={{ display: 'grid', justifyItems: 'center', paddingTop: 8 }}><Bob pose="sleeping" height={120} /></div>
        )}
        <div style={{ padding: '14px 20px' }}><Link to="/todo" className={ui.link}>All to-dos</Link></div>
      </section>
      {adding && <HabitDialog onClose={() => setAdding(false)} />}
    </Page>
  )
}

