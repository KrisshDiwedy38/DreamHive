import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, ListChecks, SquareKanban, Target } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../api/client'
import { useGoals, useUser } from '../api/queries'
import type { CalendarEvent, CalendarRange, Due } from '../api/types'
import { EventDialog } from '../components/EventForm'
import { Page } from '../components/Page'
import { Choice, VisTag, waiting } from '../components/ui'
import { cx } from '../lib/cx'
import {
  addDays, addMonths, clockTime, dayNumber, daysBetween, dueLabel, duration, fullDate, longDate, monthName, shortDate,
  shortWeekday, weekStart,
} from '../lib/format'
import { useIsPhone } from '../lib/hooks'
import ui from '../styles/ui.module.css'
import s from './Calendar.module.css'

type View = 'month' | 'week'
type Item = { key: string; event?: CalendarEvent; due?: Due }
type Open = { event?: CalendarEvent; day?: string }

const DUE = {
  milestone: { Icon: Target, name: 'Milestone due', to: (due: Due) => `/goals/${due.goal}` },
  todo: { Icon: ListChecks, name: 'To-do due', to: () => '/todo' },
  card: { Icon: SquareKanban, name: 'Card due', to: (due: Due) => `/boards/${due.board}` },
}

const firstOfMonth = (day: string) => `${day.slice(0, 8)}01`

/** Whole weeks, from the Monday before the 1st to the Sunday after the last day. */
function daysToShow(view: View, day: string): string[] {
  const start = weekStart(view === 'week' ? day : firstOfMonth(day))
  const count = view === 'week' ? 7 : Math.ceil(daysBetween(start, addMonths(firstOfMonth(day), 1)) / 7) * 7
  return Array.from({ length: count }, (_, index) => addDays(start, index))
}

/** Events first, in the order they happen, then what's due. */
function itemsOn(day: string, range: CalendarRange | undefined): Item[] {
  if (!range) return []
  const events = range.events
    .filter((event) => event.first_day <= day && day <= event.last_day)
    .sort((a, b) => Number(b.all_day) - Number(a.all_day) || (a.start_at ?? '').localeCompare(b.start_at ?? ''))
  return [
    ...events.map((event) => ({ key: `event-${event.id}`, event })),
    ...range.due.filter((due) => due.date === day).map((due) => ({ key: `${due.kind}-${due.id}`, due })),
  ]
}

export function CalendarPage() {
  const me = useUser()
  const phone = useIsPhone()
  const [wanted, setView] = useState<View>('month')
  const [day, setDay] = useState(me.today)
  const [open, setOpen] = useState<Open | null>(null)
  const view = phone ? 'month' : wanted
  const days = daysToShow(view, day)
  const [from, to] = [days[0], days[days.length - 1]]
  const query = useQuery({
    queryKey: ['calendar', from, to],
    queryFn: () => api.get<CalendarRange>(`/calendar?from=${from}&to=${to}`),
    placeholderData: keepPreviousData, // The grid stays while the next month loads.
  })
  // Moving to another month picks today if it's in there, or else the 1st.
  const step = (by: number) => {
    if (view === 'week') return setDay(addDays(day, by * 7))
    const month = addMonths(firstOfMonth(day), by)
    setDay(month.slice(0, 7) === me.today.slice(0, 7) ? me.today : month)
  }
  const month = `${monthName(day)} ${day.slice(0, 4)}`
  const title = view === 'week' ? `${shortDate(from)} to ${shortDate(to)}` : month
  const arrows = (
    <>
      <button className={ui.icon} aria-label={`Previous ${view}`} onClick={() => step(-1)}><ChevronLeft aria-hidden /></button>
      <button className={ui.icon} aria-label={`Next ${view}`} onClick={() => step(1)}><ChevronRight aria-hidden /></button>
    </>
  )
  const dialog = open && <EventDialog {...open} onClose={() => setOpen(null)} />
  const wait = query.isError ? waiting(query) : null

  if (phone) {
    const heading = day.slice(0, 4) === me.today.slice(0, 4) ? monthName(day) : month
    return (
      <Page title="Calendar" heading={heading} phoneBack={{ to: '/you', label: 'You' }} phoneActions={arrows}>
        {wait ?? <PhoneMonth days={days} day={day} range={query.data} onPick={setDay} onOpen={setOpen} />}
        {dialog}
      </Page>
    )
  }
  return (
    <Page
      title="Calendar" heading={<span className={s.title}>{title}{arrows}</span>}
      actions={(
        <>
          {!days.includes(me.today) && <button className={ui.link} onClick={() => setDay(me.today)}>Today</button>}
          <VisTag isPublic={me.privacy.calendar === 'public'} />
          <Choice<View> label="View" value={view} onChange={setView} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
          <button className={ui.btn} onClick={() => setOpen({})}>Add event</button>
        </>
      )}
    >
      {wait ?? (
        <div className={cx(s.grid, view === 'week' && s.week)}>
          {days.slice(0, 7).map((one) => <div key={one} className={s.weekday}>{shortWeekday(one)}</div>)}
          {days.map((one) => (
            <DayCell
              key={one} day={one} items={itemsOn(one, query.data)} all={view === 'week'}
              className={cx(s.day, view === 'month' && one.slice(0, 7) !== day.slice(0, 7) && s.outside, one === me.today && s.today)}
              onOpen={setOpen}
              onMore={() => {
                setDay(one)
                setView('week')
              }}
            />
          ))}
        </div>
      )}
      {dialog}
    </Page>
  )
}

const MOST = 3

function DayCell({ day, items, all, className, onOpen, onMore }: {
  day: string; items: Item[]; all: boolean; className: string; onOpen: (open: Open) => void; onMore: () => void
}) {
  // "+1 more" takes as much room as the thing itself.
  const shown = all || items.length <= MOST + 1 ? items : items.slice(0, MOST)
  return (
    <div className={className}>
      <button className={s.number} aria-label={`Add an event on ${fullDate(day)}`} onClick={() => onOpen({ day })}>{dayNumber(day)}</button>
      {shown.map((item) => <DayItem key={item.key} item={item} day={day} tall={all} onOpen={onOpen} />)}
      {shown.length < items.length && <button className={s.more} onClick={onMore}>{items.length - shown.length} more</button>}
    </div>
  )
}

function DayItem({ item, day, tall, onOpen }: { item: Item; day: string; tall: boolean; onOpen: (open: Open) => void }) {
  const navigate = useNavigate()
  if (item.due) {
    const { Icon, name, to } = DUE[item.due.kind]
    const { due } = item
    return (
      <button className={cx(s.item, s.due)} title={`${name}: ${due.title}`} aria-label={`${name}: ${due.title}`} onClick={() => navigate(to(due))}>
        <Icon aria-hidden /><span>{due.title}</span>
      </button>
    )
  }
  const event = item.event!
  // On its later days a long event has no start time to show.
  const time = !event.all_day && event.first_day === day ? clockTime(event.start_at!) : null
  return (
    <button className={s.item} title={event.title} onClick={() => onOpen({ event })}>
      <span>{time && (tall ? <time>{time}</time> : `${time} `)}{event.title}</span>
    </button>
  )
}

function PhoneMonth({ days, day, range, onPick, onOpen }: {
  days: string[]; day: string; range: CalendarRange | undefined; onPick: (day: string) => void; onOpen: (open: Open) => void
}) {
  const me = useUser()
  const items = itemsOn(day, range)
  const title = Math.abs(daysBetween(me.today, day)) <= 1 ? dueLabel(day, me.today) : fullDate(day)
  return (
    <>
      <div className={s.month}>
        {days.slice(0, 7).map((one) => <span key={one}>{shortWeekday(one)[0]}</span>)}
        {days.map((one) => {
          const count = itemsOn(one, range).length
          return (
            <button
              key={one} aria-pressed={one === day} aria-label={`${longDate(one)}${count ? `, ${count} planned` : ''}`}
              className={cx(one.slice(0, 7) !== day.slice(0, 7) && s.faded, one === me.today && s.now, count > 0 && s.dot)}
              onClick={() => onPick(one)}
            >
              <b>{dayNumber(one)}</b>
            </button>
          )
        })}
      </div>
      <div className={cx(ui.head, s.agendaHead)}><h2>{title}</h2><VisTag isPublic={me.privacy.calendar === 'public'} /></div>
      {items.map((item) => <AgendaRow key={item.key} item={item} day={day} onOpen={onOpen} />)}
      {range && !items.length && <p className={ui.sub} style={{ padding: '0 20px' }}>Nothing planned.</p>}
      <div style={{ padding: '16px 20px' }}><button className={ui.link} onClick={() => onOpen({ day })}>Add event</button></div>
    </>
  )
}

function AgendaRow({ item, day, onOpen }: { item: Item; day: string; onOpen: (open: Open) => void }) {
  const navigate = useNavigate()
  const goals = useGoals().data ?? []
  if (item.due) {
    const { due } = item
    const { name, to } = DUE[due.kind]
    return <button className={s.agenda} onClick={() => navigate(to(due))}><span>Due</span><div><b>{due.title}</b><span className={ui.soft}>{name}</span></div></button>
  }
  const event = item.event!
  const goal = goals.find((one) => one.id === event.goal)?.title
  const about = [!event.all_day && duration(event.start_at!, event.end_at!), goal].filter(Boolean).join(', ')
  const time = event.all_day || event.first_day !== day ? 'All day' : clockTime(event.start_at!)
  return (
    <button className={s.agenda} onClick={() => onOpen({ event })}>
      <span className={ui.num}>{time}</span><div><b>{event.title}</b>{about && <span className={ui.soft}>{about}</span>}</div>
    </button>
  )
}
