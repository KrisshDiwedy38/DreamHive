import { useMutation } from '@tanstack/react-query'
import { ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api/client'
import { isPublic, refresh, useHabits, useMarkHabit, useUser } from '../api/queries'
import type { Day, Habit, HabitList } from '../api/types'
import { HabitDialog } from '../components/HabitDialog'
import { HexCalendar, HexRow } from '../components/Hex'
import { BottomBar, Page } from '../components/Page'
import { Confirm, Empty, Menu, VisTag, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import { addDays, inWords, monthName, plural, weekStart } from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import { showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import { streakTitle } from './Dashboard'
import s from './Habits.module.css'
import { NotFoundPage } from './NotFound'

const oftenText = (habit: Habit) =>
  habit.times_per_week === 7 ? 'Every day' : habit.times_per_week === 1 ? 'Once a week' : `${habit.times_per_week} times a week`

const streakText = ({ streak }: Habit) => (streak.type === 'days' ? `${streak.count} in a row` : `${streak.count} this week`)

/** One habit's days as calendar cells: done or not. */
function habitDays(habit: Habit, days: Day[]): Day[] {
  const done = new Set(habit.days)
  return days.map(({ date }) => {
    const isDone = done.has(date)
    return { date, level: isDone ? 3 : 0, done: Number(isDone), total: 1 }
  })
}

/** The list is loaded before the tick, so today comes from `done_today`, which changes at once. */
function daysOf(habit: Habit, { days, today }: HabitList) {
  const others = (habit.days ?? []).filter((day) => day !== today)
  return habitDays({ ...habit, days: habit.done_today ? [...others, today] : others }, days)
}

export function HabitsPage() {
  const phone = useIsPhone()
  const query = useHabits()
  const me = useUser()
  const [adding, setAdding] = useState(false)
  const data = query.data
  const done = data?.habits.filter((habit) => habit.done_today).length ?? 0
  const sub = !data?.habits.length ? undefined : phone
    ? `${streakTitle(data.streak)}, ${done} of ${data.habits.length} done today`
    : `${streakTitle(data.streak)}. A day counts when you do at least one.`
  return (
    <Page
      title="Habits" sub={sub} phoneBack={{ to: '/you', label: 'You' }}
      actions={<><VisTag isPublic={me.privacy.habits === 'public'} /><button className={ui.btn} onClick={() => setAdding(true)}>Add habit</button></>}
      phoneActions={<button className={ui.icon} aria-label="Add habit" onClick={() => setAdding(true)}><Plus aria-hidden /></button>}
    >
      {waiting(query) ?? (data!.habits.length
        ? data!.habits.map((habit) => phone
          ? <PhoneRow key={habit.id} habit={habit} list={data!} />
          : <DeskHabit key={habit.id} habit={habit} list={data!} />)
        : <Empty pose="walking" title="No habits yet" text="Pick something small you can do most days."><button className={ui.btn} onClick={() => setAdding(true)}>Add habit</button></Empty>)}
      <Archived />
      {adding && <HabitDialog onClose={() => setAdding(false)} />}
    </Page>
  )
}

function DeskHabit({ habit, list }: { habit: Habit; list: HabitList }) {
  const mark = useMarkHabit()
  const me = useUser()
  return (
    <section className={s.habit} id={`habit-${habit.id}`}>
      <div className={s.info}>
        <h2><Link to={`/habits/${habit.id}`}>{habit.name}</Link></h2>
        <p className={ui.soft} style={{ marginTop: 4 }}>
          {oftenText(habit)}{isPublic(habit.visibility, me, 'habits') === (me.privacy.habits === 'public') ? '' : habit.visibility === 'public' ? ', public' : ', only you'}
        </p>
        <p className={s.streak}>{streakText(habit)}</p>
        <div className={s.buttons}>
          <button
            className={cx(ui.btn, ui.small, habit.done_today && ui.white)} aria-pressed={habit.done_today}
            onClick={() => mark.mutate({ habit, today: list.today, done: !habit.done_today })}
          >
            {habit.done_today ? 'Done today' : 'Mark done'}
          </button>
          <HabitMenu habit={habit} today={list.today} />
        </div>
      </div>
      <div className={s.calendar}>
        <HexCalendar days={daysOf(habit, list)} today={list.today} label={`${habit.name}: ${streakText(habit)}`} dayLabels />
      </div>
    </section>
  )
}

function PhoneRow({ habit, list }: { habit: Habit; list: HabitList }) {
  const monday = weekStart(list.today)
  const days = daysOf(habit, list)
  const week = Array.from({ length: 7 }, (_, index) => days.find((day) => day.date === addDays(monday, index))?.level ?? 0)
  const target = habit.streak.type === 'week' ? `, aiming for ${habit.times_per_week}` : ''
  return (
    <Link to={`/habits/${habit.id}`} className={s.row}>
      <div className={ui.head}>
        <div><b>{habit.name}</b><div className={ui.soft}>{streakText(habit)}{target}</div></div>
        <ChevronRight aria-hidden />
      </div>
      <div style={{ marginTop: 12 }}><HexRow levels={week} r={22} outlined={daysSince(monday, list.today)} fit /></div>
    </Link>
  )
}

const daysSince = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000)

function HabitMenu({ habit, today, outlined }: { habit: Habit; today: string; outlined?: boolean }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null)
  const change = useMutation({
    mutationFn: (body: object) => api.patch(`/habits/${habit.id}`, body),
    onSuccess: () => refresh('habits', 'dashboard'),
    onError: showError,
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/habits/${habit.id}`),
    onSuccess: () => {
      setOpen(null)
      navigate('/habits')
      void refresh('habits', 'dashboard')
    },
    onError: showError,
  })
  const yesterday = addDays(today, -1)
  const missedYesterday = habit.created_on <= yesterday && !habit.days?.includes(yesterday)
  return (
    <>
      <Menu
        label={`More for ${habit.name}`} outlined={outlined}
        items={[
          ...(missedYesterday ? [{ label: 'Mark yesterday done', onClick: () => markYesterday() }] : []),
          { label: 'Edit', onClick: () => setOpen('edit') },
          ...(habit.position > 0 ? [{ label: 'Move up', onClick: () => change.mutate({ position: habit.position - 1 }) }] : []),
          { label: 'Archive', onClick: () => change.mutate({ archived: true }) },
          { label: 'Delete', onClick: () => setOpen('delete') },
        ]}
      />
      {open === 'edit' && <HabitDialog habit={habit} onClose={() => setOpen(null)} />}
      {open === 'delete' && (
        <Confirm
          title={`Delete "${habit.name}"?`} text="Its history goes too, and your streak may change. Archive it to keep the history."
          action="Delete habit" busy={remove.isPending} onConfirm={() => remove.mutate()} onClose={() => setOpen(null)}
        />
      )}
    </>
  )

  async function markYesterday() {
    try {
      await api.put(`/habits/${habit.id}/logs/${yesterday}`)
      await refresh('habits', 'dashboard', 'me')
    } catch (error) {
      showError(error)
    }
  }
}

function Archived() {
  const query = useHabits(true)
  const restore = useMutation({
    mutationFn: (id: number) => api.patch(`/habits/${id}`, { archived: false }),
    onSuccess: () => refresh('habits', 'dashboard'),
    onError: showError,
  })
  if (!query.data?.habits.length) return null
  return (
    <section className={s.archived}>
      <h2>Archived</h2>
      <ul>
        {query.data.habits.map((habit) => (
          <li key={habit.id} className={ui.line} style={{ padding: 0 }}>
            {habit.name}
            <button className={cx(ui.link, ui.end)} onClick={() => restore.mutate(habit.id)}>Bring back</button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Mostly for phones, where a tap on a cell opens the habit. */
export function HabitPage() {
  const id = Number(useParams().id)
  const phone = useIsPhone()
  const query = useHabits()
  const mark = useMarkHabit()
  const me = useUser()
  const back = { to: '/habits', label: 'Habits' }
  const wait = waiting(query)
  if (wait) return <Page title="Habit" heading={null} back={back}>{wait}</Page>
  const list = query.data!
  const habit = list.habits.find((one) => one.id === id)
  if (!habit) return <NotFoundPage />

  const days = daysOf(habit, list)
  const total = days.filter((day) => day.done).length
  const since = habit.created_on > days[0].date ? monthName(habit.created_on) : monthName(days[0].date)
  const toggle = () => mark.mutate({ habit, today: list.today, done: !habit.done_today })
  const button = (
    <button className={cx(ui.btn, ui.big, habit.done_today && ui.white)} aria-pressed={habit.done_today} onClick={toggle}>
      {habit.done_today ? 'Done today' : 'Mark done today'}
    </button>
  )
  const sub = `${oftenText(habit)}, since ${monthName(habit.created_on)}`
  const label = `${habit.name}: ${streakText(habit)}`

  if (!phone) {
    return (
      <Page title={habit.name} back={back} sub={sub} actions={<><VisTag isPublic={isPublic(habit.visibility, me, 'habits')} />{button}<HabitMenu habit={habit} today={list.today} outlined /></>}>
        <p className={s.streak} style={{ margin: '28px 0 20px' }}>{streakText(habit)}</p>
        <HexCalendar days={days} today={list.today} label={label} months dayLabels />
        <p className={ui.sub}>{plural(total, 'day')} done since {since}</p>
      </Page>
    )
  }
  return (
    <Page title={habit.name} sub={sub} phoneBack={back} bare backActions={<HabitMenu habit={habit} today={list.today} />}>
      <div className={s.big}><HexCalendar days={days} today={list.today} label={label} weeks={13} /></div>
      <div className={s.stats}>
        <div><b>{habit.streak.count}</b><span>{habit.streak.type === 'days' ? 'days in a row' : 'times this week'}</span></div>
        <div><b>{total}</b><span>{total === 1 ? 'time' : 'times'} since {since}</span></div>
      </div>
      <p className={ui.note} style={{ margin: '26px 20px 0' }}>{encourage(habit)}</p>
      <BottomBar>{button}</BottomBar>
    </Page>
  )
}

function encourage({ done_today, streak, times_per_week }: Habit) {
  if (streak.type === 'week') {
    const left = times_per_week - streak.count
    if (left <= 0) return `that's your ${inWords(times_per_week)} for the week.`
    return `${inWords(left)} more and you hit your ${inWords(times_per_week)}.`
  }
  if (done_today) return 'done for today. see you tomorrow.'
  return streak.count ? `today makes ${inWords(streak.count + 1)} in a row.` : 'pick it back up today.'
}
