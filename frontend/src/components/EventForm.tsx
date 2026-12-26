import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { refresh, useUser } from '../api/queries'
import type { CalendarEvent, Visibility } from '../api/types'
import { cx } from '../lib/cx'
import { dayIn } from '../lib/format'
import { showError } from '../lib/ui'
import ui from '../styles/ui.module.css'
import { GoalSelect } from './TodoRow'
import { Checkbox, Dialog, Field, fieldErrors, FormError, VisibilityField } from './ui'

/** '2026-12-25T14:00' plus an hour. Plain clock time, no time zones involved. */
const hourLater = (time: string) => new Date(Date.parse(`${time}:00Z`) + 3_600_000).toISOString().slice(0, 16)

/** The next whole hour today, or nine in the morning on another day. */
function firstStart(day: string, today: string, zone: string) {
  if (day !== today) return `${day}T09:00`
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  return `${dayIn(zone, new Date())}T${String(Math.min(23, hour + 1)).padStart(2, '0')}:00`
}

const changed = () => refresh('calendar', 'dashboard', 'goal')

/** Add an event, or change one. Times are typed and saved in the person's own time zone. */
export function EventForm({ event, day, onDone }: { event?: CalendarEvent; day?: string; onDone: () => void }) {
  const me = useUser()
  const start = event?.start_at?.slice(0, 16) ?? firstStart(event?.first_day ?? day ?? me.today, me.today, me.time_zone)
  const [form, setForm] = useState({
    title: event?.title ?? '',
    all_day: event?.all_day ?? false,
    start_at: start,
    end_at: event?.end_at?.slice(0, 16) ?? hourLater(start),
    start_date: event?.first_day ?? day ?? me.today,
    end_date: event?.last_day ?? day ?? me.today,
    goal: event?.goal ?? null,
    visibility: event?.visibility ?? ('follow' as Visibility),
  })
  const save = useMutation({
    mutationFn: () => {
      const { all_day, start_at, end_at, start_date, end_date, ...rest } = form
      const times = all_day
        ? { all_day, start_date: start_date || null, end_date: end_date || null }
        : { all_day, start_at: start_at || null, end_at: end_at || null }
      const body = { ...rest, ...times }
      return event ? api.patch(`/events/${event.id}`, body) : api.post('/events', body)
    },
    onSuccess: () => {
      onDone()
      void changed()
    },
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/events/${event!.id}`),
    onSuccess: () => {
      onDone()
      void changed()
    },
    onError: showError,
  })
  const errors = fieldErrors(save.error)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      <Field label="What's happening?" value={form.title} maxLength={120} required error={errors.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <div className={ui.row} style={{ marginTop: 18, minHeight: 32 }}>
        <Checkbox checked={form.all_day} label="All day" onChange={(all_day) => setForm({ ...form, all_day })} />
        <span aria-hidden="true">All day</span>
      </div>
      {form.all_day ? (
        <div className={ui.pair}>
          <Field label="Starts" type="date" required value={form.start_date} error={errors.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value, end_date: e.target.value > form.end_date ? e.target.value : form.end_date })} />
          <Field label="Ends" type="date" required value={form.end_date} error={errors.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} />
        </div>
      ) : (
        <>
          <Field label="Starts" type="datetime-local" required value={form.start_at} error={errors.start_at} onChange={(e) => {
            const value = e.target.value
            setForm({ ...form, start_at: value, end_at: value && value >= form.end_at ? hourLater(value) : form.end_at })
          }} />
          <Field label="Ends" type="datetime-local" required value={form.end_at} error={errors.end_at} onChange={(e) => setForm({ ...form, end_at: e.target.value })} />
        </>
      )}
      <GoalSelect value={form.goal} error={errors.goal} onChange={(goal) => setForm({ ...form, goal })} />
      <VisibilityField section="calendar" value={form.visibility} onChange={(visibility) => setForm({ ...form, visibility })} />
      {form.visibility === 'public' && me.privacy.calendar === 'only_me' && (
        <p className={ui.soft} style={{ marginTop: 6 }}>Your calendar is set to only you, so nobody sees this until you change that in Settings.</p>
      )}
      <FormError error={save.error} shown={['title', 'start_at', 'end_at', 'start_date', 'end_date', 'goal']} />
      <div className={ui.actions}>
        <button className={cx(ui.btn, ui.big)} disabled={save.isPending}>{event ? 'Save' : 'Add event'}</button>
        {event && <button type="button" className={cx(ui.btn, ui.plain)} disabled={remove.isPending} onClick={() => remove.mutate()}>Delete</button>}
      </div>
    </form>
  )
}

export function EventDialog({ event, day, onClose }: { event?: CalendarEvent; day?: string; onClose: () => void }) {
  return <Dialog title={event ? 'Edit event' : 'Add an event'} onClose={onClose}><EventForm event={event} day={day} onDone={onClose} /></Dialog>
}
